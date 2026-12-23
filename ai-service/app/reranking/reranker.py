"""Cross-encoder reranking: dense candidates -> scored query/chunk pairs.

The reranker is deliberately a *second stage*. Dense retrieval (or hybrid,
later) produces a candidate pool; the cross-encoder only reorders that pool.
Authorization therefore happens before reranking: an unauthorized chunk can
never reach the model.

Scores are raw model logits, higher is better. They are not comparable across
models, which is why the model id and candidate depth are part of every eval
config row.
"""

from __future__ import annotations

from collections.abc import Sequence
from functools import lru_cache
from typing import Protocol

import numpy as np
from sentence_transformers import CrossEncoder

from app.core.config import settings
from app.schemas import AccessScope, RetrievedChunk

__all__ = [
    "CrossEncoderReranker",
    "RerankError",
    "RerankedIndex",
    "Reranker",
    "rerank_hits",
]


class SearchIndex(Protocol):
    """The part of an index the reranker wrapper needs."""

    @property
    def size(self) -> int: ...

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]: ...


class _Predictor(Protocol):
    def predict(
        self,
        inputs: Sequence[tuple[str, str]],
        *,
        batch_size: int,
        show_progress_bar: bool,
    ) -> object: ...


class Reranker(Protocol):
    def score(self, query: str, texts: Sequence[str]) -> list[float]: ...


class RerankError(RuntimeError):
    """The reranker returned an unusable score vector."""


@lru_cache(maxsize=1)
def _default_model() -> CrossEncoder:
    """Load the configured cross-encoder once per process, on CPU."""
    return CrossEncoder(
        settings.reranker_model,
        device="cpu",
        max_length=settings.rerank_max_length,
    )


class CrossEncoderReranker:
    """Score (query, chunk) pairs with a sentence-transformers CrossEncoder."""

    def __init__(self, model: _Predictor | None = None) -> None:
        self._model = model if model is not None else _default_model()

    def score(self, query: str, texts: Sequence[str]) -> list[float]:
        """Return one raw logit per candidate text, in the same order."""
        cleaned = query.strip()
        if not cleaned:
            raise ValueError("query must not be blank")
        if not texts:
            return []
        if any(not text.strip() for text in texts):
            raise ValueError("candidate texts must not be blank")

        pairs = [(cleaned, text) for text in texts]
        raw = self._model.predict(
            pairs,
            batch_size=settings.rerank_batch_size,
            show_progress_bar=False,
        )
        scores = np.asarray(raw, dtype=np.float64).reshape(-1)

        if scores.size != len(texts):
            raise RerankError(f"reranker returned {scores.size} scores for {len(texts)} candidates")
        if not np.isfinite(scores).all():
            raise RerankError("reranker returned a non-finite score")
        return [float(value) for value in scores]


def rerank_hits(
    query: str,
    hits: Sequence[RetrievedChunk],
    reranker: Reranker,
    *,
    top_k: int,
) -> list[RetrievedChunk]:
    """Reorder candidates by rerank score and renumber them 1..top_k.

    Ties keep the incoming (dense) order, so the result is deterministic.
    """
    if top_k <= 0:
        raise ValueError("top_k must be positive")
    cleaned = query.strip()
    if not cleaned:
        raise ValueError("query must not be blank")
    if not hits:
        return []

    scores = reranker.score(cleaned, [hit.text for hit in hits])
    if len(scores) != len(hits):
        raise RerankError(f"reranker returned {len(scores)} scores for {len(hits)} candidates")

    order = sorted(range(len(hits)), key=lambda index: scores[index], reverse=True)
    selected = order[: min(top_k, len(hits))]
    return [
        hits[index].model_copy(update={"score": float(scores[index]), "rank": rank})
        for rank, index in enumerate(selected, start=1)
    ]


class RerankedIndex:
    """Wrap a search index with dense-candidate retrieval + reranking."""

    def __init__(
        self,
        index: SearchIndex,
        reranker: Reranker,
        *,
        candidate_k: int | None = None,
    ) -> None:
        depth = settings.rerank_candidate_k if candidate_k is None else candidate_k
        if depth <= 0:
            raise ValueError("candidate_k must be positive")

        self.index = index
        self.reranker = reranker
        self.candidate_k = depth
        self.size = index.size

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        """Retrieve a scoped candidate pool, then rerank it."""
        if top_k <= 0:
            raise ValueError("top_k must be positive")

        candidates = self.index.search(
            query,
            scope,
            top_k=max(self.candidate_k, top_k),
        )
        return rerank_hits(query, candidates, self.reranker, top_k=top_k)
