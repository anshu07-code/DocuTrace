"""Ingestion pipeline for one uploaded document version.

Flow:
    file -> parse -> normalize -> chunk -> embed -> public.chunks

This service does NOT authorise anything. The Express backend already checked
permissions before enqueueing the job. This service only validates the file
and writes searchable chunks.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
from psycopg_pool import ConnectionPool

from app.chunking.chunker import chunk_document
from app.core.config import settings
from app.db import get_pool
from app.embeddings.embedder import embed_documents
from app.parsers import parse_document
from app.preprocessing import normalize_document
from app.schemas import Chunk, ParsedDocument

__all__ = [
    "CHUNKER_VERSION",
    "IngestResult",
    "IngestionError",
    "ingest_document_file",
]

CHUNKER_VERSION = "structure-v1"
_CONTENT_BLOCK_KINDS = frozenset(
    {"heading", "paragraph", "table", "list", "title"}
)


class IngestionError(Exception):
    """Typed ingestion failure returned to the Node worker."""

    def __init__(
        self,
        code: str,
        message: str,
        *,
        status_code: int = 422,
    ) -> None:
        super().__init__(message)
        self.code = code
        self.status_code = status_code


@dataclass(frozen=True)
class IngestResult:
    org_id: str
    collection_id: str
    document_id: str
    version_id: str
    page_count: int
    chunk_count: int
    page_coverage_percent: float
    chunker_version: str
    embedding_model: str
    low_text: bool


def _page_coverage_percent(document: ParsedDocument) -> float:
    """Pages that contain meaningful text blocks (ignore header/footer only pages)."""
    covered_pages = sum(
        1
        for page in document.pages
        if any(
            block.kind in _CONTENT_BLOCK_KINDS
            and bool(block.text.strip())
            for block in page.blocks
        )
    )
    return round((covered_pages / document.page_count) * 100.0, 2)


def _store_chunks(
    *,
    pool: ConnectionPool,
    org_id: str,
    collection_id: str,
    document_id: str,
    version_id: str,
    chunks: list[Chunk],
    vectors: np.ndarray,
    embedding_model: str,
    activate: bool,
) -> None:
    rows = [
        (
            f"{document_id}:{version_id}:{chunk.ordinal:04d}",
            org_id,
            collection_id,
            document_id,
            version_id,
            chunk.ordinal,
            chunk.text,
            chunk.token_count,
            chunk.page_start,
            chunk.page_end,
            list(chunk.heading_path),
            list(chunk.block_ids),
            CHUNKER_VERSION,
            embedding_model,
            activate,
            vector,
        )
        for chunk, vector in zip(chunks, vectors, strict=True)
    ]

    with pool.connection() as conn:
        with conn.transaction():
            if activate:
                # Naya version active ho raha hai to purane version ke
                # chunks retrieval se hata do.
                conn.execute(
                    """
                    UPDATE chunks
                    SET is_active = false
                    WHERE org_id = %s
                      AND document_id = %s
                      AND version_id <> %s
                      AND is_active
                    """,
                    (org_id, document_id, version_id),
                )

            # Idempotency: same version dobara ingest ho to purane chunks
            # delete karke fresh insert karo.
            conn.execute(
                """
                DELETE FROM chunks
                WHERE org_id = %s
                  AND document_id = %s
                  AND version_id = %s
                """,
                (org_id, document_id, version_id),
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


def ingest_document_file(
    source_path: Path,
    *,
    org_id: str,
    collection_id: str,
    document_id: str,
    version_id: str,
    activate: bool = True,
) -> IngestResult:
    source = Path(source_path)

    try:
        document = parse_document(
            source,
            document_id=document_id,
            detect_tables=True,
        )
    except ValueError as exc:
        message = str(exc)
        unsupported = (
            "unsupported" in message.lower()
            or "legacy" in message.lower()
        )
        raise IngestionError(
            "UNSUPPORTED_FILE_TYPE" if unsupported else "PARSE_FAILED",
            message,
            status_code=415 if unsupported else 422,
        ) from exc
    except Exception as exc:
        raise IngestionError(
            "PARSE_FAILED",
            f"failed to parse document: {exc}",
        ) from exc

    if document.page_count > settings.max_ingest_pages:
        raise IngestionError(
            "TOO_MANY_PAGES",
            f"document has {document.page_count} pages; "
            f"maximum is {settings.max_ingest_pages}",
        )

    normalized = normalize_document(document)

    try:
        chunks = chunk_document(normalized, mode="structure")
    except Exception as exc:
        raise IngestionError(
            "PARSE_FAILED",
            f"failed to chunk document: {exc}",
        ) from exc

    if not chunks:
        raise IngestionError(
            "EMPTY_DOCUMENT",
            "no searchable text chunks were produced",
        )

    try:
        vectors = embed_documents([chunk.text for chunk in chunks])
    except Exception as exc:
        raise IngestionError(
            "EMBED_FAILED",
            f"embedding failed: {exc}",
            status_code=500,
        ) from exc

    if len(vectors) != len(chunks):
        raise IngestionError(
            "EMBED_FAILED",
            "embedding count did not match chunk count",
            status_code=500,
        )

    coverage = _page_coverage_percent(normalized)

    try:
        _store_chunks(
            pool=get_pool(),
            org_id=org_id,
            collection_id=collection_id,
            document_id=document_id,
            version_id=version_id,
            chunks=chunks,
            vectors=vectors,
            embedding_model=settings.embedding_model,
            activate=activate,
        )
    except Exception as exc:
        raise IngestionError(
            "STORE_FAILED",
            f"chunk storage failed: {exc}",
            status_code=500,
        ) from exc

    return IngestResult(
        org_id=org_id,
        collection_id=collection_id,
        document_id=document_id,
        version_id=version_id,
        page_count=document.page_count,
        chunk_count=len(chunks),
        page_coverage_percent=coverage,
        chunker_version=CHUNKER_VERSION,
        embedding_model=settings.embedding_model,
        low_text=(
            coverage < settings.low_text_coverage_threshold_percent
        ),
    )