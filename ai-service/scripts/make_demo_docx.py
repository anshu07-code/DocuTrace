"""Generate a small demo DOCX under .tmp for local inspection (not part of the
corpus; the corpus remains the five public PDFs)."""

from pathlib import Path

from docx import Document

OUT = Path(__file__).resolve().parents[1] / ".tmp" / "sample_policy.docx"


def main() -> None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    document = Document()
    section = document.sections[0]
    section.header.paragraphs[0].text = "CONFIDENTIAL - INTERNAL"
    section.footer.paragraphs[0].text = "Page 1 of 1"

    document.add_heading("Sample Policy", level=0)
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

    document.add_heading("2. Special Provisions", level=1)
    document.save(OUT)
    print(f"wrote {OUT}")


if __name__ == "__main__":
    main()
