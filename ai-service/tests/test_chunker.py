"""Chunking acceptance tests (Day 3).

Synthetic documents keep the tests fast and let us force branches the corpus
does not hit (oversized blocks, overlap carry, TOC pages). One real PDF smoke
test checks integration end-to-end.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from app.chunking.chunker import chunk_document
from app.parsers import parse_document
from app.schemas import BBox, Page, ParsedDocument, TextBlock

RAW = Path(__file__).resolve().parents[1] / "data" / "raw"


def _block(
    block_id: str,
    text: str,
    *,
    page: int = 1,
    kind: str = "paragraph",
    level: int | None = None,
) -> TextBlock:
    """Build one valid TextBlock without touching a real file."""
    return TextBlock(
        block_id=block_id,
        page_no=page,
        kind=kind,
        text=text,
        bbox=BBox(x0=0.0, y0=0.0, x1=1.0, y1=1.0),
        level=level,
    )


def _document(
    *blocks: TextBlock,
    toc_pages: frozenset[int] = frozenset(),
) -> ParsedDocument:
    """Group blocks into pages 1..max_page (gaps are empty pages)."""
    by_page: dict[int, list[TextBlock]] = {}
    for block in blocks:
        by_page.setdefault(block.page_no, []).append(block)

    page_count = max(by_page) if by_page else 1
    pages = tuple(
        Page(
            page_no=page_no,
            width=100.0,
            height=200.0,
            is_toc=page_no in toc_pages,
            blocks=tuple(by_page.get(page_no, [])),
        )
        for page_no in range(1, page_count + 1)
    )
    return ParsedDocument(
        document_id="synthetic",
        source_path="synthetic.txt",
        title=None,
        page_count=page_count,
        pages=pages,
    )


def _small_blocks(count: int) -> list[TextBlock]:
    """40 blocks of ~20 tokens each: enough to force several chunks."""
    return [
        _block(f"p001-b{index:02d}", " ".join(["word"] * 20))
        for index in range(1, count + 1)
    ]


def test_budget_ordinals_and_determinism() -> None:
    document = _document(*_small_blocks(40))
    chunks = chunk_document(document, mode="fixed")

    assert len(chunks) >= 2
    assert [chunk.ordinal for chunk in chunks] == list(range(len(chunks)))
    assert all(0 < chunk.token_count <= 480 for chunk in chunks)
    assert len({chunk.chunk_id for chunk in chunks}) == len(chunks)

    again = chunk_document(document, mode="fixed")
    assert [chunk.model_dump() for chunk in chunks] == [
        chunk.model_dump() for chunk in again
    ]


def test_overlap_carries_tail_blocks() -> None:
    chunks = chunk_document(_document(*_small_blocks(40)), mode="fixed")

    for previous, current in zip(chunks, chunks[1:], strict=False):
        assert set(previous.block_ids) & set(current.block_ids)


def test_structure_mode_builds_heading_paths() -> None:
    document = _document(
        _block("p001-b01", "1. Scope", kind="heading", level=1),
        _block("p001-b02", "Scope body text."),
        _block("p001-b03", "1.1 Storage", kind="heading", level=2),
        _block("p001-b04", "Storage body text."),
        _block("p002-b01", "2. Other", kind="heading", level=1, page=2),
        _block("p002-b02", "Other body text.", page=2),
    )

    chunks = chunk_document(document, mode="structure")

    assert [chunk.heading_path for chunk in chunks] == [
        ("1. Scope",),
        ("1. Scope", "1.1 Storage"),
        ("2. Other",),
    ]
    assert all("1. Scope" not in chunk.text for chunk in chunks)
    assert not any(
        "Scope body" in chunk.text and "Storage body" in chunk.text
        for chunk in chunks
    )
    assert chunks[0].page_start == 1
    assert chunks[-1].page_start == 2


def test_headers_footers_title_and_toc_are_skipped() -> None:
    document = _document(
        _block("p001-b01", "Report title", kind="title"),
        _block("p001-b02", "Running header", kind="header"),
        _block("p001-b03", "Body content that should be indexed."),
        _block("p001-b04", "Page 1", kind="footer"),
        _block("p002-b01", "Contents 1. Scope .... 3", page=2),
        toc_pages=frozenset({2}),
    )

    text = "\n".join(chunk.text for chunk in chunk_document(document, mode="fixed"))

    assert "Body content" in text
    assert "Report title" not in text
    assert "Running header" not in text
    assert "Page 1" not in text
    assert "Contents" not in text


@pytest.mark.parametrize("mode", ["fixed", "recursive"])
def test_oversized_block_is_split(mode: str) -> None:
    giant = "This is one sentence about security controls. " * 400
    chunks = chunk_document(_document(_block("p001-b01", giant)), mode=mode)

    assert len(chunks) > 1
    assert all(0 < chunk.token_count <= 480 for chunk in chunks)
    # Each piece is its own chunk, so block ids stay unique inside a chunk.
    assert all(len(chunk.block_ids) == 1 for chunk in chunks)


@pytest.mark.parametrize(
    ("overlap", "target", "maximum"),
    [(400, 400, 480), (500, 400, 480), (400, 500, 480)],
)
def test_invalid_budget_is_rejected(overlap: int, target: int, maximum: int) -> None:
    document = _document(_block("p001-b01", "some text"))
    with pytest.raises(ValueError, match="0 <= overlap"):
        chunk_document(
            document,
            target_tokens=target,
            max_tokens=maximum,
            overlap_tokens=overlap,
        )


def test_real_pdf_smoke() -> None:
    document = parse_document(RAW / "it_acceptable_use_strathclyde.pdf")
    chunks = chunk_document(document, mode="structure")

    assert chunks
    assert all(
        1 <= chunk.page_start <= chunk.page_end <= document.page_count
        for chunk in chunks
    )
    section = next(
        chunk
        for chunk in chunks
        if any("Unacceptable Use" in heading for heading in chunk.heading_path)
    )
    assert section.heading_path[-1] == "3.9 Unacceptable Use"