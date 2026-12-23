"""Seed Postgres chunks from an existing local .npz index (Day 11)."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import settings
from app.db import get_pool
from app.retrieval.local_index import LocalIndex


def _db_chunk_id(document_id: str, version_id: str, ordinal: int) -> str:
    # Local chunk ids are document_id:c0000, without a version.
    # The database needs versioned ids so multiple versions can coexist.
    return f"{document_id}:{version_id}:{ordinal:04d}"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--index",
        type=Path,
        default=settings.index_dir / "corpus.npz",
    )
    parser.add_argument("--org-id", default="eval")
    parser.add_argument("--version-id", default="v1")
    parser.add_argument("--chunker-version", default="structure-v1")
    args = parser.parse_args(argv)

    index = LocalIndex.load(args.index)
    document_ids = sorted({chunk.document_id for chunk in index.chunks})

    rows = [
        (
            _db_chunk_id(chunk.document_id, args.version_id, chunk.ordinal),
            args.org_id,
            None,
            chunk.document_id,
            args.version_id,
            chunk.ordinal,
            chunk.text,
            chunk.token_count,
            chunk.page_start,
            chunk.page_end,
            list(chunk.heading_path),
            list(chunk.block_ids),
            args.chunker_version,
            index.embedding_model,
            True,
            vector,
        )
        for chunk, vector in zip(index.chunks, index.vectors, strict=True)
    ]

    pool = get_pool()
    try:
        with pool.connection() as conn:
            with conn.transaction():
                conn.execute(
                    """
                    DELETE FROM chunks
                    WHERE org_id = %s
                      AND version_id = %s
                      AND document_id = ANY(%s)
                    """,
                    (args.org_id, args.version_id, document_ids),
                )
                with conn.cursor() as cur:
                    cur.executemany(
                        """
                        INSERT INTO chunks (
                            chunk_id, org_id, collection_id, document_id, version_id,
                            ordinal, text, token_count, page_start, page_end,
                            heading_path, block_ids, chunker_version, embedding_model,
                            is_active, embedding
                        )
                        VALUES (
                            %s, %s, %s, %s, %s,
                            %s, %s, %s, %s, %s,
                            %s, %s, %s, %s,
                            %s, %s
                        )
                        """,
                        rows,
                    )
            conn.execute("ANALYZE chunks")
    finally:
        pool.close()

    print(f"seeded {len(rows)} chunks into org={args.org_id!r} version={args.version_id!r}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
