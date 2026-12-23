"""Postgres connection pool shared by retrieval and ingestion scripts."""

from __future__ import annotations

from functools import lru_cache

from pgvector.psycopg import register_vector
from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.core.config import settings

__all__ = ["close_pool", "get_pool", "ping"]


def _configure(conn: Connection) -> None:
    """Run once for every new physical connection."""
    register_vector(conn)
    conn.row_factory = dict_row

    # Trusted integer from config, not user input.
    conn.execute(f"SET statement_timeout = {int(settings.db_statement_timeout_ms)}")
    conn.commit()


@lru_cache(maxsize=1)
def get_pool() -> ConnectionPool:
    if settings.database_url is None:
        raise RuntimeError("DATABASE_URL is not set")

    kwargs: dict[str, object] = {}
    if settings.db_disable_prepared_statements:
        # Supabase/Supavisor transaction pooler cannot keep server-side
        # prepared statements across transactions.
        kwargs["prepare_threshold"] = None

    return ConnectionPool(
        conninfo=settings.database_url.get_secret_value(),
        min_size=settings.db_pool_min_size,
        max_size=settings.db_pool_max_size,
        timeout=settings.db_pool_timeout_s,
        configure=_configure,
        kwargs=kwargs,
        open=True,
    )


def close_pool() -> None:
    if get_pool.cache_info().currsize:
        get_pool().close()
        get_pool.cache_clear()


def ping() -> None:
    with get_pool().connection() as conn:
        conn.execute("SELECT 1")
