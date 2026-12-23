"""pgvector dense search and Postgres full-text search.

Both implementations enforce AccessScope before any row is scored or
returned. The AI service never authorises; it only applies the scope the
backend gave it.
"""

from __future__ import annotations

from typing import Any

from psycopg import Connection
from psycopg_pool import ConnectionPool

from app.core.config import settings
from app.embeddings.embedder import embed_query
from app.schemas import AccessScope, RetrievedChunk

__all__ = ["PostgresDenseIndex", "PostgresKeywordIndex"]


def _scope_is_queryable(scope: AccessScope) -> bool:
    if scope.is_deny_all:
        return False

    if scope.allow_all and settings.environment.strip().lower() == "production":
        raise PermissionError("allow_all scope is disabled in production")

    return True


def _scope_clause(
    scope: AccessScope,
    *,
    prefix: str = "",
) -> tuple[str, dict[str, Any]]:
    """Return tenant/active/document filters as parameterised SQL."""
    params: dict[str, Any] = {"org_id": scope.tenant_id}
    clauses = [
        f"{prefix}org_id = %(org_id)s",
        f"{prefix}is_active",
    ]

    if not scope.allow_all:
        clauses.append(f"{prefix}document_id = ANY(%(document_ids)s)")
        params["document_ids"] = sorted(scope.document_ids)

    return " AND ".join(clauses), params


def _set_hnsw_search(conn: Connection) -> None:
    # SET LOCAL only affects the current transaction.
    # pgvector >= 0.5 supports hnsw.ef_search.
    conn.execute(f"SET LOCAL hnsw.ef_search = {int(settings.db_hnsw_ef_search)}")


def _row_to_hit(row: dict[str, Any], rank: int) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=row["chunk_id"],
        document_id=row["document_id"],
        ordinal=row["ordinal"],
        text=row["text"],
        token_count=row["token_count"],
        page_start=row["page_start"],
        page_end=row["page_end"],
        heading_path=tuple(row["heading_path"] or ()),
        block_ids=tuple(row["block_ids"]),
        score=float(row["score"]),
        rank=rank,
    )


class _PostgresIndex:
    def __init__(self, pool: ConnectionPool) -> None:
        self.pool = pool

    @property
    def size(self) -> int:
        with self.pool.connection() as conn:
            row = conn.execute("SELECT count(*) AS n FROM chunks").fetchone()
        return int(row["n"])


class PostgresDenseIndex(_PostgresIndex):
    """Dense cosine search over chunks.embedding."""

    def __init__(
        self,
        pool: ConnectionPool,
        *,
        embedding_model: str | None = None,
    ) -> None:
        super().__init__(pool)
        self.embedding_model = embedding_model or settings.embedding_model

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        if top_k <= 0:
            raise ValueError("top_k must be positive")
        if not _scope_is_queryable(scope):
            return []

        query_vector = embed_query(query)
        where_sql, params = _scope_clause(scope)
        params.update(
            {
                "embedding_model": self.embedding_model,
                "query_vector": query_vector,
                "limit": top_k,
            }
        )

        sql = f"""
            SELECT
                chunk_id,
                document_id,
                ordinal,
                text,
                token_count,
                page_start,
                page_end,
                heading_path,
                block_ids,
                1 - (embedding <=> %(query_vector)s::vector) AS score
            FROM chunks
            WHERE {where_sql}
              AND embedding_model = %(embedding_model)s
            ORDER BY embedding <=> %(query_vector)s::vector, chunk_id
            LIMIT %(limit)s
        """

        with self.pool.connection() as conn:
            with conn.transaction():
                _set_hnsw_search(conn)
                rows = conn.execute(sql, params).fetchall()

        return [_row_to_hit(row, rank) for rank, row in enumerate(rows, start=1)]


class PostgresKeywordIndex(_PostgresIndex):
    """Postgres full-text search with BM25-like OR term matching."""

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        if top_k <= 0:
            raise ValueError("top_k must be positive")
        if not _scope_is_queryable(scope):
            return []
        if not query.strip():
            return []

        where_sql, params = _scope_clause(scope, prefix="c.")
        params.update({"query": query, "limit": top_k})

        sql = f"""
            WITH q AS (
                SELECT replace(
                    websearch_to_tsquery('english', %(query)s)::text,
                    ' & ', ' | '
                )::tsquery AS query
            )
            SELECT
                c.chunk_id,
                c.document_id,
                c.ordinal,
                c.text,
                c.token_count,
                c.page_start,
                c.page_end,
                c.heading_path,
                c.block_ids,
                ts_rank(c.tsv, q.query) AS score
            FROM chunks c
            CROSS JOIN q
            WHERE {where_sql}
              AND c.tsv @@ q.query
            ORDER BY score DESC, c.chunk_id
            LIMIT %(limit)s
        """

        with self.pool.connection() as conn:
            rows = conn.execute(sql, params).fetchall()

        return [_row_to_hit(row, rank) for rank, row in enumerate(rows, start=1)]
