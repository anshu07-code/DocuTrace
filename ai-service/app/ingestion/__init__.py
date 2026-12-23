"""Document ingestion: parse -> normalize -> chunk -> embed -> store."""

from app.ingestion.service import (
    CHUNKER_VERSION,
    IngestionError,
    IngestResult,
    ingest_document_file,
)

__all__ = [
    "CHUNKER_VERSION",
    "IngestResult",
    "IngestionError",
    "ingest_document_file",
]