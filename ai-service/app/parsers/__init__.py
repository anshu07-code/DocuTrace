"""Parsers that turn uploaded files into :class:`ParsedDocument`."""

from pathlib import Path

from app.parsers.docx import parse_docx
from app.parsers.pdf import parse_pdf
from app.schemas import ParsedDocument

__all__ = ["parse_document", "parse_docx", "parse_pdf"]


def parse_document(
    path: str | Path,
    *,
    document_id: str | None = None,
    detect_tables: bool = True,
) -> ParsedDocument:
    """Parse a PDF or DOCX, choosing the parser by content type.

    This is the entry point the ingestion pipeline and the CLI share, so the
    accepted formats are decided here and nowhere else. Legacy ``.doc`` is
    rejected with an actionable message instead of being opened as a ZIP.
    """
    source = Path(path)
    suffix = source.suffix.lower()

    if suffix == ".pdf":
        return parse_pdf(source, document_id=document_id, detect_tables=detect_tables)
    if suffix == ".docx":
        return parse_docx(source, document_id=document_id)
    if suffix == ".doc":
        raise ValueError("legacy .doc files are not supported; please save as .docx")
    raise ValueError(f"unsupported file type: {suffix or '(no extension)'}")
