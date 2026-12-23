"""Hybrid retrieval: dense + BM25 candidates fused with reciprocal rank fusion.

RRF is rank-based, so it needs no score calibration between cosine similarity
and BM25. The two candidate lists are scoped independently before fusion; an
unauthorized chunk cannot enter either list. Reranking (when enabled) remains a
third stage on top of the fused candidate pool.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Protocol

from app.schemas import AccessScope, RetrievedChunk

__all__ = ["HybridIndex", "SearchIndex", "reciprocal_rank_fusion"]


class SearchIndex(Protocol):
    @property
    def size(self) -> int: ...

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]: ...


def reciprocal_rank_fusion(
    ranked_lists: Sequence[Sequence[RetrievedChunk]],
    *,
    rrf_k: int = 60,
    top_k: int = 5,
) -> list[RetrievedChunk]:
    """Fuse ranked lists with ``sum(1 / (rrf_k + rank))`` per unique chunk."""
    if rrf_k <= 0:
        raise ValueError("rrf_k must be positive")
    if top_k <= 0:
        raise ValueError("top_k must be positive")

    scores: dict[str, float] = {}
    chunks: dict[str, RetrievedChunk] = {}
    first_ranks: dict[str, list[int | None]] = {}
    list_count = len(ranked_lists)

    for list_index, hits in enumerate(ranked_lists):
        for rank, hit in enumerate(hits, start=1):
            scores[hit.chunk_id] = scores.get(hit.chunk_id, 0.0) + 1.0 / (rrf_k + rank)
            chunks.setdefault(hit.chunk_id, hit)
            ranks = first_ranks.setdefault(hit.chunk_id, [None] * list_count)
            if ranks[list_index] is None:
                ranks[list_index] = rank

    order = sorted(
        scores,
        key=lambda chunk_id: (
            -scores[chunk_id],
            *(rank if rank is not None else float("inf") for rank in first_ranks[chunk_id]),
            chunk_id,
        ),
    )
    return [
        chunks[chunk_id].model_copy(update={"score": scores[chunk_id], "rank": rank})
        for rank, chunk_id in enumerate(order[:top_k], start=1)
    ]


class HybridIndex:
    """Dense and keyword candidate retrieval followed by RRF."""

    def __init__(
        self,
        dense: SearchIndex,
        keyword: SearchIndex,
        *,
        dense_k: int = 30,
        keyword_k: int = 30,
        candidate_k: int = 40,
        rrf_k: int = 60,
    ) -> None:
        for name, value in (
            ("dense_k", dense_k),
            ("keyword_k", keyword_k),
            ("candidate_k", candidate_k),
            ("rrf_k", rrf_k),
        ):
            if value <= 0:
                raise ValueError(f"{name} must be positive")

        self.dense = dense
        self.keyword = keyword
        self.dense_k = dense_k
        self.keyword_k = keyword_k
        self.candidate_k = candidate_k
        self.rrf_k = rrf_k
        self.size = dense.size

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        """Retrieve both scoped lists, fuse them, and return the top ``top_k``."""
        if top_k <= 0:
            raise ValueError("top_k must be positive")
        if scope.is_deny_all:
            return []

        requested = min(top_k, self.candidate_k)
        dense_hits = self.dense.search(query, scope, top_k=self.dense_k)
        keyword_hits = self.keyword.search(query, scope, top_k=self.keyword_k)
        return reciprocal_rank_fusion(
            [dense_hits, keyword_hits],
            rrf_k=self.rrf_k,
            top_k=min(requested, len(dense_hits) + len(keyword_hits)),
        )
