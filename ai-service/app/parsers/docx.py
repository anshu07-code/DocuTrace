"""DOCX -> :class:`ParsedDocument`.

A DOCX has no fixed page grid, so this parser emits one synthetic page
(``page_no=1``) and moves the structure where it actually lives: heading
*styles*. ``level`` is taken from the style name (``Heading 3`` -> level 3),
and the chunker later turns the heading cascade into a ``heading_path``
citation breadcrumb. There is no concept of a PDF page number to cite.

Only ``document.body`` is read. Section headers/footers are skipped by design
(Day 2 preprocessing), as are table-of-contents styled paragraphs, so a TOC
never leaks into the index or the citation path.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from pathlib import Path

from docx import Document as DocxDocument
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph

from app.schemas import BBox, Page, ParsedDocument, TextBlock

__all__ = ["parse_docx"]

# python-docx marks a merged cell by reusing the same <w:tc> element across
# rows; keeping the element ids seen stops duplicates from merged cells.
_TABLE_BBOX = BBox(x0=0.0, y0=0.0, x1=0.0, y1=0.0)
_NUMBER_RE = re.compile(r"^(\d+(?:\.\d+)*)\.?(?:\s+(?=[A-Za-z])|\s*$)")


def _is_heading_style(name: str) -> bool:
    return bool(re.fullmatch(r"(?:heading|title)\s*(\d+)?", name, re.IGNORECASE))


def _heading_level_from_style(name: str) -> int | None:
    match = re.fullmatch(r"heading\s*(\d+)", name, re.IGNORECASE)
    if match is None:
        return None
    return min(int(match.group(1)), 3)


def _is_toc_style(name: str) -> bool:
    return "toc" in name.lower()


def _is_list_paragraph(paragraph: Paragraph, name: str) -> bool:
    lowered = name.lower()
    if lowered.startswith("list"):
        return True
    if paragraph._p.pPr is not None and paragraph._p.pPr.numPr is not None:  # noqa: SLF001
        return True
    return False


def _all_bold(paragraph: Paragraph) -> bool:
    runs = [run for run in paragraph.runs if run.text.strip()]
    return bool(runs) and all(run.bold for run in runs)


def _cell_lines(table: Table) -> Iterator[str]:
    for row in table.rows:
        seen: set[int] = set()
        for cell in row.cells:
            if id(cell._tc) in seen:  # noqa: SLF001
                continue
            seen.add(id(cell._tc))
            for line in cell.text.splitlines():
                line = re.sub(r"\s+", " ", line).strip()
                if line:
                    yield line


def _iter_body_blocks(parent: DocxDocument) -> Iterator[Paragraph | Table]:
    for child in parent.element.body.iterchildren():
        if child.tag == qn("w:p"):
            yield Paragraph(child, parent)
        elif child.tag == qn("w:tbl"):
            yield Table(child, parent)


def _parse_body(document: DocxDocument) -> tuple[list[TextBlock], list[str]]:
    blocks: list[TextBlock] = []
    warnings: list[str] = []
    toc_skipped = 0
    title_seen = False

    for body_block in _iter_body_blocks(document):
        if isinstance(body_block, Table):
            for line in _cell_lines(body_block):
                blocks.append(_make_block(blocks, kind="table", text=line, level=None))
            continue

        raw = body_block.text.strip()
        if not raw:
            continue
        name = (body_block.style.name or "").strip()

        if _is_toc_style(name):
            toc_skipped += 1
            continue

        if _is_heading_style(name) or (
            _NUMBER_RE.match(raw) and len(raw) <= 120 and _all_bold(body_block)
        ):
            level = _heading_level_from_style(name) or 1
            if name.lower().startswith("title") and not title_seen:
                title_seen = True
                blocks.append(_make_block(blocks, kind="title", text=raw, level=None))
            else:
                blocks.append(_make_block(blocks, kind="heading", text=raw, level=level))
        elif _is_list_paragraph(body_block, name):
            blocks.append(_make_block(blocks, kind="list", text=raw, level=None))
        else:
            blocks.append(_make_block(blocks, kind="paragraph", text=raw, level=None))

    if toc_skipped:
        warnings.append(f"skipped {toc_skipped} table-of-contents paragraph(s)")
    return blocks, warnings


def _make_block(
    blocks: list[TextBlock],
    *,
    kind: str,
    text: str,
    level: int | None,
) -> TextBlock:
    return TextBlock(
        block_id=f"p001-b{len(blocks) + 1:02d}",
        page_no=1,
        kind=kind,  # type: ignore[arg-type]
        text=text,
        bbox=_TABLE_BBOX,
        level=level,
    )


def parse_docx(path: str | Path, *, document_id: str | None = None) -> ParsedDocument:
    """Parse ``path`` into the pipeline's document contract (single page)."""
    source = Path(path)
    if not source.is_file():
        raise FileNotFoundError(f"DOCX not found: {source}")
    if source.suffix.lower() != ".docx":
        raise ValueError(f"not a DOCX file: {source}")

    doc_id = document_id or source.stem
    if not doc_id.strip():
        raise ValueError("document_id must not be blank")

    try:
        document = DocxDocument(source)
    except Exception as exc:  # PackageNotFoundError / BadZipFile / KeyError
        raise ValueError(f"cannot read DOCX: {source}") from exc

    blocks, warnings = _parse_body(document)
    if not blocks:
        warnings.append("no body text found in DOCX")

    title_block = next((block for block in blocks if block.kind == "title"), None)
    return ParsedDocument(
        document_id=doc_id,
        source_path=str(source),
        title=title_block.text if title_block is not None else None,
        page_count=1,
        pages=(
            Page(
                page_no=1,
                width=0.0,
                height=0.0,
                is_toc=False,
                blocks=tuple(blocks),
            ),
        ),
        warnings=tuple(warnings),
    )
