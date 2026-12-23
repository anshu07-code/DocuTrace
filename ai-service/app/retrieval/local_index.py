"""Exact in_memory vector index for retrieval.

This is a development stand-in for pgvector (Day 11): one numpy matrix, exact
cosine search, one .npz artifact. The access-scope contract is the part that
must survive the swap.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from app.core.config import settings
from app.embeddings.embedder import embed_documents, embed_query
from app.schemas import AccessScope, Chunk, RetrievedChunk

__all__ = ["LocalIndex"]

_FORMAT_VERSION = 1
_INDEX_SUFFIX = ".npz"


@dataclass
class LocalIndex:
    """A local in-memory vector index for retrieval."""

    chunks: list[Chunk]
    vectors: np.ndarray
    embedding_dim: int
    embedding_model: str

    def __post_init__(self) -> None:
        self.vectors = np.asarray(self.vectors, dtype=np.float32)

        if self.vectors.ndim != 2:
            raise ValueError("vectors must be a 2-D array")
        if self.vectors.shape != (len(self.chunks), self.embedding_dim):
            raise ValueError("chunks and vectors do not line up")
        if len({chunk.chunk_id for chunk in self.chunks}) != len(self.chunks):
            raise ValueError("chunk_id values must be unique in an index")
        if not np.isfinite(self.vectors).all():
            raise ValueError("vectors contain NaN or infinity")

        norms = np.linalg.norm(self.vectors, axis=1)
        if not np.allclose(norms, 1.0, atol=1e-3):
            raise ValueError("vectors must be L2-normalized")

    @classmethod
    def build(cls, chunks: list[Chunk]) -> LocalIndex:
        if not chunks:
            raise ValueError("cannot build an index from zero chunks")

        return cls(
            chunks=list(chunks),
            vectors=embed_documents([chunk.text for chunk in chunks]),
            embedding_model=settings.embedding_model,
            embedding_dim=settings.embedding_dim,
        )

    @property
    def size(self) -> int:
        return len(self.chunks)

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        if top_k <= 0:
            raise ValueError("top_k must be positive")
        if scope.is_deny_all:
            return []

        allowed = np.array(
            [scope.allows(chunk.document_id) for chunk in self.chunks],
            dtype=bool,
        )
        allowed_indices = np.flatnonzero(allowed)
        if allowed_indices.size == 0:
            return []

        query_vector = embed_query(query)
        scores = self.vectors[allowed_indices] @ query_vector
        order = np.argsort(-scores, kind="stable")
        top = order[: min(top_k, order.size)]

        results: list[RetrievedChunk] = []
        for rank, local_position in enumerate(top, start=1):
            chunk = self.chunks[int(allowed_indices[local_position])]
            results.append(
                RetrievedChunk(
                    **chunk.model_dump(),
                    score=float(scores[local_position]),
                    rank=rank,
                )
            )
        return results

    def save(self, path: Path) -> None:
        path = Path(path)
        if path.suffix != _INDEX_SUFFIX:
            raise ValueError("index path must end with .npz")

        path.parent.mkdir(parents=True, exist_ok=True)
        metadata = {
            "format_version": _FORMAT_VERSION,
            "embedding_model": self.embedding_model,
            "embedding_dim": self.embedding_dim,
            "chunks": [chunk.model_dump(mode="json") for chunk in self.chunks],
        }
        temp_path = path.with_name(f"{path.name}.tmp")
        with temp_path.open("wb") as handle:
            np.savez(
                handle,
                vectors=self.vectors,
                metadata=np.array(json.dumps(metadata, ensure_ascii=False)),
            )
        temp_path.replace(path)

    @classmethod
    def load(cls, path: Path) -> LocalIndex:
        path = Path(path)
        if path.suffix != _INDEX_SUFFIX:
            raise ValueError("index path must end with .npz")

        with np.load(path, allow_pickle=False) as data:
            vectors = data["vectors"]
            metadata = json.loads(str(data["metadata"]))

        if not isinstance(metadata, dict) or metadata.get("format_version") != _FORMAT_VERSION:
            raise ValueError("unsupported or corrupt index metadata")

        index = cls(
            chunks=[Chunk.model_validate(item) for item in metadata["chunks"]],
            vectors=vectors,
            embedding_model=metadata["embedding_model"],
            embedding_dim=metadata["embedding_dim"],
        )
        if index.embedding_model != settings.embedding_model:
            raise ValueError(
                f"index was built with {index.embedding_model}, "
                f"but settings use {settings.embedding_model}"
            )
        return index
