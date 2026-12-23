"""Build Postgres-backed retrieval configurations from one shared pool.

Both the API process and the evaluation/gate scripts must use the same wiring;
otherwise a green gate would not describe the path that actually serves answers.
"""

from __future__ import annotations

import hashlib
import json
from typing import Literal

from psycopg_pool import ConnectionPool

from app.core.config import settings
from app.reranking.reranker import CrossEncoderReranker, RerankedIndex, Reranker
from app.retrieval.hybrid import HybridIndex, SearchIndex
from app.retrieval.postgres_index import PostgresDenseIndex, PostgresKeywordIndex

__all__ = [
    "ACTIVE_RETRIEVAL_CONFIG",
    "CONFIGS",
    "PostgresConfig",
    "active_retrieval_config_hash",
    "build_postgres_index",
]

# Best measured quality on corpus-v2 (R@3/R@5 = 1.000, MRR 0.947, nDCG@5 0.960)
# and ~3x faster than hybrid-rerank depth 40 on CPU.
ACTIVE_RETRIEVAL_CONFIG: PostgresConfig = "dense-rerank"

PostgresConfig = Literal["dense", "keyword", "hybrid", "dense-rerank", "hybrid-rerank"]

CONFIGS: tuple[PostgresConfig, ...] = (
    "dense",
    "keyword",
    "hybrid",
    "dense-rerank",
    "hybrid-rerank",
)


def build_postgres_index(
    config: PostgresConfig,
    pool: ConnectionPool,
    *,
    reranker: Reranker | None = None,
) -> SearchIndex:
    dense = PostgresDenseIndex(pool)
    keyword = PostgresKeywordIndex(pool)

    if config == "dense":
        return dense
    if config == "keyword":
        return keyword

    hybrid = HybridIndex(
        dense,
        keyword,
        dense_k=settings.hybrid_dense_k,
        keyword_k=settings.hybrid_keyword_k,
        candidate_k=settings.hybrid_candidate_k,
        rrf_k=settings.hybrid_rrf_k,
    )

    if config == "hybrid":
        return hybrid

    active_reranker = reranker or CrossEncoderReranker()
    if config == "dense-rerank":
        return RerankedIndex(
            dense,
            active_reranker,
            candidate_k=settings.rerank_candidate_k,
        )
    if config == "hybrid-rerank":
        return RerankedIndex(
            hybrid,
            active_reranker,
            candidate_k=settings.hybrid_candidate_k,
        )

    raise ValueError(f"unknown config: {config}")


def active_retrieval_config_hash() -> str:
    """Stable hash of the retrieval settings that produced an answer.

    Stored on messages so a historical answer can be tied back to the exact
    embedding/rerank/RRF configuration without persisting secrets.
    """

    payload = {
        "retrieval_config": ACTIVE_RETRIEVAL_CONFIG,
        "embedding_model": settings.embedding_model,
        "query_prefix": settings.query_prefix,
        "reranker_model": settings.reranker_model,
        "rerank_candidate_k": settings.rerank_candidate_k,
        "rerank_max_length": settings.rerank_max_length,
        "hybrid_dense_k": settings.hybrid_dense_k,
        "hybrid_keyword_k": settings.hybrid_keyword_k,
        "hybrid_candidate_k": settings.hybrid_candidate_k,
        "hybrid_rrf_k": settings.hybrid_rrf_k,
    }
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()
