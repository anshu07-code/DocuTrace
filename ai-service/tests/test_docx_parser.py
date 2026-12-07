"""Tests for the Day 2 DOCX parser and the format dispatcher.

The fixture DOCX is built at runtime with python-docx: this keeps the test
deterministic and avoids committing a binary. It exercises headers/footers
(which must be skipped), heading styles, list styles, tables, merged cells,
and the TOC-styled paragraph skip.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from docx import Document

from app.cli import main
from app.parsers import parse_document
from app.parsers.docx import parse_docx
from app.parsers.pdf import parse_pdf


def _build_fixture(path: Path) -> Path:
    document = Document()

    section = document.sections[0]
    section.header.paragraphs[0].text = "CONFIDENTIAL - INTERNAL"
    section.footer.paragraphs[0].text = "Page 1 of 1"

    document.add_heading("Sample Policy", level=0)  # Title
    document.add_heading("1. Scope", level=1)
    document.add_paragraph("The café’s ﬁle — keep “everything” secure.", style="Normal")

    document.add_heading("1.1 Storage", level=2)
    document.add_paragraph("Encrypt data at rest", style="List Bullet")

    document.add_heading("1.1.1 Backups", level=3)
    document.add_paragraph("Keep a weekly backup.", style="Normal")

    table = document.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "Control"
    table.cell(0, 1).text = "Requirement"
    table.cell(1, 0).text = "A.1"
    table.cell(1, 1).text = "Encrypt data"
    merged = table.cell(1, 0).merge(table.cell(1, 1))
    merged.text = "A.1 merged encryption"

    document.add_heading("2. Special Provisions", level=1)

    # A numbered "heading" styled as a bold body paragraph must still be caught.
    paragraph = document.add_paragraph()
    run = paragraph.add_run("2.1 Bold but not a heading style")
    run.bold = True

    document.add_paragraph("Contents ............ 1", style="TOC Heading")

    document.save(path)
    return path


@pytest.fixture(scope="module")
def fixture_path(tmp_path_factory: pytest.TempPathFactory) -> Path:
    return _build_fixture(tmp_path_factory.mktemp("docx") / "sample_policy.docx")


@pytest.fixture(scope="module")
def parsed(fixture_path: Path):
    return parse_docx(fixture_path, document_id="sample_policy")


def test_docx_metadata(parsed) -> None:
    assert parsed.document_id == "sample_policy"
    assert parsed.page_count == 1
    assert parsed.pages[0].page_no == 1
    assert parsed.title == "Sample Policy"


def test_docx_blocks_and_heading_levels(parsed) -> None:
    by_kind: dict[str, list[str]] = {}
    for block in parsed.pages[0].blocks:
        by_kind.setdefault(block.kind, []).append(block.text)

    headings = [
        (block.level, block.text) for block in parsed.pages[0].blocks if block.kind == "heading"
    ]
    assert (1, "1. Scope") in headings
    assert (2, "1.1 Storage") in headings
    assert (3, "1.1.1 Backups") in headings
    # Bold body-paragraph numbered heading fallback.
    assert (1, "2.1 Bold but not a heading style") in headings

    # List-style paragraph.
    assert "Encrypt data at rest" in by_kind["list"]

    # Table cells, merged cells deduplicated.
    table_texts = by_kind["table"]
    assert "A.1 merged encryption" in table_texts
    assert table_texts.count("A.1 merged encryption") == 1
    assert "Control" in table_texts


def test_docx_headers_footers_and_toc_are_skipped(parsed) -> None:
    texts = [block.text for block in parsed.pages[0].blocks]
    assert "CONFIDENTIAL - INTERNAL" not in texts
    assert "Page 1 of 1" not in texts
    assert not any("Contents" in text for text in texts)
    assert any("skipped 1 table-of-contents paragraph(s)" in w for w in parsed.warnings)


def test_docx_block_ids_are_unique(parsed) -> None:
    block_ids = [block.block_id for block in parsed.pages[0].blocks]
    assert len(block_ids) == len(set(block_ids))


def test_docx_errors(fixture_path: Path, tmp_path: Path) -> None:
    with pytest.raises(ValueError, match="not a DOCX"):
        parse_docx(RAW / "SOURCES.md")
    with pytest.raises(FileNotFoundError):
        parse_docx(tmp_path / "missing.docx")


RAW = Path(__file__).resolve().parents[1] / "data" / "raw"


def test_docx_rejects_pdf_input(tmp_path: Path) -> None:
    from app.schemas import ParsedDocument  # noqa: F401  (import sanity)

    _build_fixture(tmp_path / "x.docx")
    with pytest.raises(ValueError, match="not a PDF"):
        parse_pdf(tmp_path / "x.docx")


def test_parse_document_dispatches(fixture_path: Path) -> None:
    document = parse_document(fixture_path)
    assert document.page_count == 1
    assert document.pages[0].blocks[0].kind == "title"


def test_parse_document_rejects_legacy_doc(tmp_path: Path) -> None:
    legacy = tmp_path / "old.doc"
    legacy.write_bytes(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")
    with pytest.raises(ValueError, match="legacy .doc"):
        parse_document(legacy)


def test_cli_parses_docx(
    fixture_path: Path, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    output = tmp_path / "sample_policy.json"
    code = main(["parse", str(fixture_path), "--normalize", "--headings", "--json", str(output)])
    assert code == 0
    stdout = capsys.readouterr().out
    assert "1 pages" in stdout
    assert "1.1.1 Backups" in stdout
    assert "norm    : on" in stdout

    data = json.loads(output.read_text(encoding="utf-8"))
    assert data["title"] == "Sample Policy"
    assert data["page_count"] == 1
    # Normalisation folded the curly apostrophe, curly quotes, and em dash.
    normalized = {block["text"] for page in data["pages"] for block in page["blocks"]}
    assert any('The café\'s file - keep "everything" secure.' in text for text in normalized)
