# Corpus sources

Five public PDFs, downloaded **2026-12-06** as local test fixtures for the
DocuTrace ingestion pipeline. Copyright remains with the publishers. They are
committed here so the pipeline is reproducible offline; do not redistribute
them separately from this project. Before making the repository public, either
verify each publisher's terms or replace this folder with a fetch script.

| File | Publisher | Pages | Chars (text layer) | Source URL |
|---|---|---:|---:|---|
| `staff_handbook_borders.pdf` | Borders College (Scotland) | 31 | 48,784 | https://www.borderscollege.ac.uk/sites/default/files/2024-10/Staff%20Handbook.pdf |
| `travel_expenses_bristol.pdf` | University of Bristol | 66 | 87,996 | https://www.bristol.ac.uk/media-library/sites/finance/documents/Travel%20and%20Expenses%20Policy%202026%2009.pdf |
| `it_acceptable_use_strathclyde.pdf` | University of Strathclyde | 7 | 13,106 | https://www.strath.ac.uk/media/ps/isd/cybersecurity/AcceptableUsePolicy.pdf |
| `nist_ai_risk_management_framework.pdf` | NIST (US Government, public domain) | 48 | 106,430 | https://nvlpubs.nist.gov/nistpubs/ai/NIST.AI.100-1.pdf |
| `attention_is_all_you_need.pdf` | arXiv 1706.03762 | 15 | 39,483 | https://arxiv.org/pdf/1706.03762 |

**Total: 167 pages, ~295k characters (~74k tokens, ~230 chunks at 400/80).**

## Why these five

The corpus deliberately contains *different PDF generation pipelines*, because
that is what breaks naive parsers in production. One clean document would make
Day 1 look easy and Day 6 fail.

| File | Generator / layout | What it tests |
|---|---|---|
| `staff_handbook_borders.pdf` | macOS Quartz; paragraphs already grouped into blocks | Size-based headings (48/24/18/16.1pt), dotted-leader TOC (p3), a repeated running header at body size, and a **24pt bold date ("August 2024") that must not become a heading** |
| `travel_expenses_bristol.pdf` | Microsoft Word; **one block per line** | Paragraph merging, bold-at-body-size headings (12pt), 30pt appendix titles that **wrap across two lines**, footer page numbers at y≈779, and **tables on 40 pages** |
| `it_acceptable_use_strathclyde.pdf` | Microsoft Word; numbered sections | `1. Introduction` style headings, 28/18/12pt hierarchy, body 11pt, revision-history table |
| `nist_ai_risk_management_framework.pdf` | Clean government publication | Body 12pt vs headings 17.2pt, long TOC, figures, professional typography |
| `attention_is_all_you_need.pdf` | LaTeX, **two columns** | Column order, math symbols, captions. Expected to interleave blocks until Day 2 adds column detection |

## Measured properties (PyMuPDF 2.2)

- **No scanned pages.** Every page has a real text layer; empty pages: 0.
- **No U+FFFD.** All documents extract cleanly. Non-ASCII is limited to `' ' " " – • £`,
  which Day 2 normalizes.
- **Two block models.** Borders: 4–10 blocks/page (paragraph-level). Bristol:
  ~25–29 blocks/page (line-level). The parser must merge line-level blocks but
  must be idempotent on paragraph-level ones.
- **Body sizes vary per document:** 12pt (Borders, Bristol, NIST), 11pt
  (Strathclyde), 10pt (Attention). Never hard-code 12.
- **Heading sizes vary:** 48/24/18/16.1 (Borders), 30/16/12 bold (Bristol),
  28/18/12 (Strathclyde), 17.2 (NIST), 17.2 + 12 bold (Attention).
- **Footer page numbers** are 12pt regular at y≈779 on a 842pt page (Bristol,
  Borders); position + repetition, not font size, identifies them.
- **TOC pages with dot leaders:** Borders p3, Bristol p3. If not skipped, every
  TOC line becomes a fake heading or a fake chunk.
- **Tables:** `page.find_tables()` finds tables on 40 pages of the Bristol file,
  including 2-table pages. Plain `get_text()` flattens them into loose lines
  ("Allowable Cost? Rate Comments" / "Yes for business travel only" / "24p per
  business mile"), so table structure is a later milestone, not a Day 1 feature.

## Rejected candidates

| Candidate | Reason |
|---|---|
| Downing College, Cambridge staff handbook (94 pp) | MuPDF reports `unknown cid font type` ×4 and `syntax error in array`; the cover title is split into single-letter spans. Text silently disappears on affected pages — the worst kind of fixture. |
| Cardiff University Travel & Expenses Policy | Served behind a Cloudflare managed challenge; not reliably fetchable in CI. |

## Adding documents

1. Download to `data/raw/`.
2. Run the parse CLI and record pages, median block length, heading count, and
   any `U+FFFD` in the output.
3. Add a row to the table above with publisher, page count, and source URL.
4. Keep the total corpus between 60 and 250 pages. Below ~60 pages retrieval
   metrics are trivially perfect; above ~250 pages CPU embedding starts to slow
   iteration for no evaluation benefit.
