"""Acceptance tests for the Day 1 PDF parser on the real corpus.

The five PDFs are the fixtures: mocking PyMuPDF would test the mock, not the
extraction behaviour that later chunking depends on. Parsing them with table
detection takes roughly 40 s, so the parsed documents are session-scoped.
Expected counts are a regression baseline; changing them requires a deliberate
parser change and an update to ``docs/parsing.md``.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from app.cli import main
from app.parsers.pdf import parse_pdf
from app.schemas import ParsedDocument

RAW = Path(__file__).resolve().parents[1] / "data" / "raw"

CORPUS = {
    "staff_handbook_borders": {
        "file": "staff_handbook_borders.pdf",
        "title": "Staff Handbook",
        "pages": 31,
        "headings": 63,
        "prose": 242,
        "tables": 0,
        "toc": [3],
    },
    "travel_expenses_bristol": {
        "file": "travel_expenses_bristol.pdf",
        "title": "Travel and Expenses Policy",
        "pages": 66,
        "headings": 64,
        "prose": 382,
        "tables": 739,
        "toc": [3, 4, 5, 6, 7],
    },
    "it_acceptable_use_strathclyde": {
        "file": "it_acceptable_use_strathclyde.pdf",
        "title": "Information Security - Acceptable Use Policy",
        "pages": 7,
        "headings": 21,
        "prose": 33,
        "tables": 24,
        "toc": [2],
    },
    "nist_ai_risk_management_framework": {
        "file": "nist_ai_risk_management_framework.pdf",
        "title": "Artificial Intelligence Risk Management Framework (AI RMF 1.0)",
        "pages": 48,
        "headings": 36,
        "prose": 243,
        "tables": 489,
        "toc": [4, 5],
    },
    "attention_is_all_you_need": {
        "file": "attention_is_all_you_need.pdf",
        "title": "Attention Is All You Need",
        "pages": 15,
        "headings": 25,
        "prose": 150,
        "tables": 227,
        "toc": [],
    },
}


@pytest.fixture(scope="session")
def documents() -> dict[str, ParsedDocument]:
    return {
        document_id: parse_pdf(RAW / spec["file"], document_id=document_id)
        for document_id, spec in CORPUS.items()
    }


@pytest.mark.parametrize("document_id", CORPUS)
def test_corpus_metadata(documents: dict[str, ParsedDocument], document_id: str) -> None:
    expected = CORPUS[document_id]
    document = documents[document_id]

    blocks = [block for page in document.pages for block in page.blocks]
    prose = [block for block in blocks if block.kind in {"paragraph", "list"}]

    assert document.page_count == expected["pages"]
    assert document.title == expected["title"]
    assert sum(block.kind == "heading" for block in blocks) == expected["headings"]
    assert len(prose) == expected["prose"]
    assert sum(block.kind == "table" for block in blocks) == expected["tables"]
    assert [page.page_no for page in document.pages if page.is_toc] == expected["toc"]


@pytest.mark.parametrize("document_id", CORPUS)
def test_document_integrity(documents: dict[str, ParsedDocument], document_id: str) -> None:
    document = documents[document_id]
    assert [page.page_no for page in document.pages] == list(range(1, document.page_count + 1))

    block_ids = [block.block_id for page in document.pages for block in page.blocks]
    assert len(block_ids) == len(set(block_ids))

    for page in document.pages:
        for block in page.blocks:
            assert block.page_no == page.page_no
            assert block.bbox.x0 <= block.bbox.x1
            assert block.bbox.y0 <= block.bbox.y1
            assert (block.level is not None) == (block.kind == "heading")


def test_borders_headings_are_real_subsections(documents: dict[str, ParsedDocument]) -> None:
    document = documents["staff_handbook_borders"]
    headings = [
        block.text for page in document.pages for block in page.blocks if block.kind == "heading"
    ]

    # Word subheadings that are only bold, not numbered, are still headings.
    assert "Compassionate Leave" in headings
    assert "Jury Service and Witness Duty" in headings
    # A date in the header band must not become a heading.
    assert "August 2024" not in headings


def test_attention_reports_skipped_rotated_lines(documents: dict[str, ParsedDocument]) -> None:
    warnings = documents["attention_is_all_you_need"].warnings
    assert any("skipped 283 rotated line(s)" in warning for warning in warnings)


def test_attention_preserves_spaces_between_pymupdf_spans(
    documents: dict[str, ParsedDocument],
) -> None:
    document = documents["attention_is_all_you_need"]
    text = " ".join(block.text for page in document.pages for block in page.blocks)

    assert "The encoder is composed of a stack of N = 6 identical layers." in text
    assert "Theencoderiscomposed" not in text


def test_nist_preserves_spaces_between_pymupdf_spans(
    documents: dict[str, ParsedDocument],
) -> None:
    document = documents["nist_ai_risk_management_framework"]
    text = " ".join(block.text for page in document.pages for block in page.blocks)

    assert "GOVERN is a cross-cutting function" in text
    assert "GOVERNis" not in text


def test_page_numbers_are_one_based(documents: dict[str, ParsedDocument]) -> None:
    document = documents["it_acceptable_use_strathclyde"]
    first = document.pages[0]
    assert first.page_no == 1
    assert first.blocks[0].block_id.startswith("p001-")


def test_missing_file_and_wrong_suffix_are_rejected(tmp_path: Path) -> None:
    with pytest.raises(FileNotFoundError):
        parse_pdf(tmp_path / "missing.pdf")

    not_pdf = tmp_path / "notes.md"
    not_pdf.write_text("not a pdf", encoding="utf-8")
    with pytest.raises(ValueError, match="not a PDF"):
        parse_pdf(not_pdf)


def test_cli_writes_json_and_reports_summary(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    output = tmp_path / "nested" / "strathclyde.json"
    code = main(
        [
            "parse",
            str(RAW / "it_acceptable_use_strathclyde.pdf"),
            "--headings",
            "--json",
            str(output),
        ]
    )

    assert code == 0
    stdout = capsys.readouterr().out
    assert "7 pages" in stdout
    assert "3.9 Unacceptable Use" in stdout
    assert "json    :" in stdout

    data = json.loads(output.read_text(encoding="utf-8"))
    assert data["document_id"] == "it_acceptable_use_strathclyde"
    assert data["page_count"] == 7
    assert len(data["pages"]) == 7


def test_cli_rejects_bad_input(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["parse", str(RAW / "SOURCES.md")]) == 1
    assert "unsupported file type: .md" in capsys.readouterr().err

    assert (
        main(["parse", str(RAW / "it_acceptable_use_strathclyde.pdf"), "--document-id", " "]) == 1
    )
    assert "must not be blank" in capsys.readouterr().err
