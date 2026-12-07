"""Tests for Unicode/document normalisation (Day 2)."""

from __future__ import annotations

import pytest

from app.preprocessing import normalize_document, normalize_text
from app.schemas import BBox, Page, ParsedDocument, TextBlock


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("The café’s ﬁle", "The café's file"),
        ("“quoted” — dash", '"quoted" - dash'),
        ("A\u00a0B\u2007C", "A B C"),
        ("soft\u00adhyphen", "softhyphen"),
        ("wide\u200bzero", "widezero"),
        ("A\x00B\x1fC", "A B C"),
        ("Ligature ①②", "Ligature 12"),
        ("  multiple\t spaces  ", "multiple spaces"),
        ("en–dash 3–7", "en-dash 3-7"),
    ],
)
def test_normalize_text(raw: str, expected: str) -> None:
    assert normalize_text(raw) == expected


def test_normalize_text_is_idempotent() -> None:
    sample = "The “café’s” ﬁle — résumé — soft\u00adhyphen."
    once = normalize_text(sample)
    assert normalize_text(once) == once


@pytest.mark.parametrize("empty", ["", "   ", "\u200b\u200b", "\u00a0"])
def test_normalize_text_empty(empty: str) -> None:
    assert normalize_text(empty) == ""


def _block(block_id: str, text: str) -> TextBlock:
    return TextBlock(
        block_id=block_id,
        page_no=1,
        kind="paragraph",
        text=text,
        bbox=BBox(x0=0, y0=0, x1=10, y1=10),
    )


def _document(*blocks: TextBlock) -> ParsedDocument:
    return ParsedDocument(
        document_id="demo",
        source_path="demo.txt",
        title="The “Title”",
        page_count=1,
        pages=(
            Page(
                page_no=1,
                width=100.0,
                height=200.0,
                blocks=tuple(blocks),
            ),
        ),
    )


def test_normalize_document_normalises_title_and_blocks() -> None:
    document = _document(
        _block("p001-b01", "The “café’s” ﬁle — stored."),
        _block("p001-b02", "Keep it safe, no\u00a0break."),
    )
    normalized = normalize_document(document)
    assert normalized.title == 'The "Title"'
    assert [b.text for b in normalized.pages[0].blocks] == [
        'The "café\'s" file - stored.',
        "Keep it safe, no break.",
    ]
    assert [b.block_id for b in normalized.pages[0].blocks] == ["p001-b01", "p001-b02"]


def test_normalize_document_drops_empty_blocks() -> None:
    document = _document(
        _block("p001-b01", "keep me"),
        _block("p001-b02", "\u200b\u200b"),
    )
    normalized = normalize_document(document)
    assert [b.text for b in normalized.pages[0].blocks] == ["keep me"]
    assert any("dropped 1 block(s)" in warning for warning in normalized.warnings)


def test_normalize_document_preserves_structure() -> None:
    document = _document(
        _block("p001-b01", "plain text"),
        _block("p001-b02", "with “curly” — quotes"),
    )
    normalized = normalize_document(document)
    assert normalized.page_count == document.page_count
    assert len(normalized.pages[0].blocks) == 2
    assert [b.block_id for b in normalized.pages[0].blocks] == ["p001-b01", "p001-b02"]


def test_normalize_document_none_title_stays_none() -> None:
    document = ParsedDocument(
        document_id="demo",
        source_path="demo.txt",
        title=None,
        page_count=1,
        pages=(
            Page(
                page_no=1,
                width=100.0,
                height=200.0,
                blocks=(_block("p001-b01", "body"),),
            ),
        ),
    )
    assert normalize_document(document).title is None
