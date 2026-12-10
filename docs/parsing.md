# Parsing (Day 1)

This note records what the PDF parser does, how it was accepted on the v1
corpus, and which limitations are deliberate. It is written before chunking so
later changes can be judged against real numbers instead of guesses.

Code: `ai-service/app/parsers/pdf.py`
Contract: `ai-service/app/schemas.py` (`ParsedDocument`, `Page`, `TextBlock`, `BBox`)
CLI: `ai-service/app/cli.py`

## Contract

`ParsedDocument` is a frozen Pydantic model:

- `document_id`, `source_path`, `title`, `page_count`
- `pages`: ordered `1..page_count`, no gaps
- `warnings`: non-fatal findings (scanned page, rotated text, columns)
- every block has a deterministic `block_id` (`p{page:03d}-b{index:02d}`),
  1-based `page_no`, `kind`, text, PDF-point `bbox`, and `level` only for headings

The parser does **not** normalize prose, chunk, deduplicate, OCR, or interpret
meaning. Those belong to later stages.

## Pipeline

1. **Lines, not blocks.** Extract every horizontal text line with its size,
   bold ratio, and bbox. PyMuPDF sometimes groups a heading and the following
   body into one block; classifying whole blocks would turn a whole section into
   a heading.
2. **Tables first.** `page.find_tables()` marks table regions. Lines whose
   centre falls inside a table bbox become `table` blocks so column headers do
   not masquerade as section headings. Table rows are not reconstructed.
3. **Header/footer bands.** Lines in the top 12% or bottom 12% are candidates;
   they become `header`/`footer` only when the normalized text repeats across
   pages or looks like a page number. Fixed positions alone are not enough.
4. **Merge lines into paragraphs.** Consecutive lines merge when the vertical
   gap is small, left/centre/right geometry agrees (including a hanging indent
   of up to 60 pt for Word numbered paragraphs), sizes are compatible, and both
   lines are in the same region. Hyphenated line breaks rejoin only when the
   continuation starts lowercase.
5. **Classify.** Order matters: header/footer, title, table, TOC page, caption,
   list, heading, paragraph. Headings require a size ratio ≥ 1.18 plus boldness,
   capitalization, numbering, or short length; bold-only lines can qualify when
   short. Date lines (`August 2024`) and affiliations are rejected.
6. **Report.** Emit the contract plus warnings. Nothing is silently dropped.

## Acceptance on the v1 corpus

Run from `ai-service/`:

```powershell
uv run python -m app.cli parse data/raw/<file>.pdf --headings --json .tmp/<name>.json
```

Times are the parser's CPU time with table detection enabled, on the Day 1
machine. They describe relative cost, not a service SLO.

| Document | Pages | Title | Headings | Prose blocks | Median prose | Table blocks | TOC | Time |
|---|---:|---|---:|---:|---:|---:|---|---:|
| Staff Handbook (Borders) | 31 | Staff Handbook | 63 | 242 | 139 chars | 0 | p3 | 5.5 s |
| Travel and Expenses (Bristol) | 66 | Travel and Expenses Policy | 64 | 382 | 94 chars | 739 | pp3–7 | 17.0 s |
| Acceptable Use (Strathclyde) | 7 | Information Security - Acceptable Use Policy | 21 | 33 | 188 chars | 24 | p2 | 1.6 s |
| NIST AI RMF 1.0 | 48 | Artificial Intelligence Risk Management Framework (AI RMF 1.0) | 36 | 243 | 284 chars | 489 | pp4–5 | 11.8 s |
| Attention Is All You Need | 15 | Attention Is All You Need | 25 | 150 | 153 chars | 227 | none | 5.1 s |

**Verdict:** the Day 0 criterion — `parse` prints correct page numbers — is
met. Page numbers are 1-based and identical to a PDF viewer's page number;
blocks carry the page they came from; JSON round-trips through the contract.

Two earlier informal expectations were wrong and are retired:

- **63 Borders headings is correct, not over-detection.** The handbook uses
  bold subsection headings such as `Compassionate Leave`, `Sickness Absence`,
  and `Jury Service and Witness Duty`, each followed by body paragraphs. The
  parser labels them `heading` (all level 1 because the source does not number
  them and their font size is close to body size).
- **Median prose length is not an acceptance target.** Policy documents are
  made of short clauses, lists, and FAQ answers. A median of 94–284 characters
  is the corpus, not a parser defect. Chunking quality will be judged on
  retrieval metrics in Day 5–6, not on paragraph length.

Table-block counts look large because every line inside a table is emitted as
its own block (Bristol 739, NIST 489). This is intentional: it prevents table
text from entering paragraphs or headings. Row reconstruction can be added
later without changing the contract.

## Known limitations (deliberate for Day 1)

1. **Flat hierarchy when the source only bolds subheadings.** Borders
   subsections and Bristol appendix items all become level 1. Numbered headings
   (`3.2.1`) do get levels 2–3. If this hurts citation breadcrumbs, infer
   hierarchy from position/size in Day 2–3.
2. **Tables are line-level, not row-level.** No cell/row/column model yet.
3. **Two-column reading order is not resolved — and the corpus does not need
   it yet.** The parser only warns. Span-level inspection confirmed that every
   corpus page, including the Attention references, is single-column: the
   references flow full-width (x 108–504) in citation order, so there is no
   interleaved text to fix. Bristol/NIST two-column-looking pages are all real
   table regions, which the line-level table handling already covers. A
   column reader stays deferred until a true multi-column document is added to
   the corpus; until then the existing heuristic will flag one if it appears.
4. **Rotated text is skipped** (283 lines in Attention, 3 in NIST). These are
   side stamps/watermarks, not body text. The count is reported.
5. **No OCR.** Empty pages produce an explicit warning; a scanned PDF is later
   reported as `INDEXED_LOW_TEXT`, never as garbage chunks.
6. **Console encoding.** PowerShell may print U+2019 as `�`. The JSON is
   correct UTF-8. Set `$env:PYTHONIOENCODING='utf-8'` to read it on screen.

## Day 9a: PDF span whitespace fix (`corpus-v2`)

PyMuPDF sometimes emits inter-word spaces as their own whitespace-only spans. On
the NIST and Attention PDFs a line can look like
`['The', ' ', 'encoder', ' ', 'is', ...]`. The parser used to drop every
whitespace-only span and join the rest with `""`, producing fused text such as
`Theencoderiscomposedof...`. That broke BM25 tokenisation and weakened
cross-encoder inputs; dense BGE was robust enough to hide most of the damage.

The fix in `_extract_page` is intentionally small:

1. join **all** raw span text (including whitespace spans),
2. collapse repeated whitespace, then
3. use only non-whitespace spans for font-size/bold-ratio measurements.

Regression tests cover both the Attention phrase
`The encoder is composed of a stack of N = 6 identical layers.` and the NIST
phrase `GOVERN is a cross-cutting function`. They fail on the old parser.

Effects on the v1 corpus:

- Heading, prose, and table-block counts are unchanged; the fix restores spaces
  inside existing blocks rather than reclassifying them.
- NIST structure chunks drop from 79 to 69 because tokenisation now matches
  words instead of fused strings. The rebuilt index is `corpus-v2`: **254
  chunks** across 5 documents / 167 pages.
- Median prose length rises only where spaces were missing: NIST 270 → 284
  chars, Attention 150 → 153 chars.
- One gold label needed canonicalisation: `strathclyde-05` now uses the real
  heading `5. Non-compliance` instead of the fused `5.Non-compliance`.
  `gold_v1` and `gold_v2` stay byte-identical; the corrected 50-question file is
  `gold_v3.jsonl`, and the only change is that one section string.

This is a corpus change, so all new measurements use `corpus-v2` + `gold_v3`;
historical `corpus-v1` rows are kept and never edited. See
`docs/evaluation.md` and `docs/experiments.md`.

## CLI behaviour

- `parse <path>` — summary; `--headings` prints the outline.
- `--no-tables` — skips `find_tables()` (Attention: 5.1 s → 1.8 s); table
  headers can then appear as headings. PDF only.
- `--normalize` — applies Unicode normalization before printing/writing.
- `--document-id` — overrides the default file stem; blank is rejected.
- `--json PATH` — writes the full `ParsedDocument`; parent directories are
  created.
- Missing file, unsupported suffix, encrypted PDF, empty PDF, and blank
  document id exit with code 1 and a short error on stderr.

## Day 2: DOCX parsing and normalization

### DOCX (``app/parsers/docx.py``)

A DOCX has no page grid, so the parser emits one synthetic page
(``page_no=1``, ``width == height == 0.0`` — the `Page` schema was relaxed
from `gt=0` to `ge=0` on Day 2 to allow this signal). Structure lives in
heading *styles* instead:

- `Title` -> one `title` block; subsequent Title-style paragraphs become
  headings.
- `Heading N` -> `heading` with `level = min(N, 3)`.
- A bold, numbered body paragraph that fits on one line is treated as a
  heading fallback, so documents that fake headings with direct formatting are
  still navigable.
- `List Bullet`/`List Number` styles (or any paragraph with numbering) ->
  `list`.
- Tables are read in body order; each non-empty cell line becomes a `table`
  block. Merged cells are deduplicated by their underlying XML element so a
  merge is never counted twice.
- **Headers/footers are never read** (only `document.body` is iterated).
- TOC-styled paragraphs are skipped and counted in a warning, so a table of
  contents never leaks into the index or citation breadcrumbs.
- Only top-level body blocks are handled; content nested inside a table cell
  is flattened to cell text, not to headings.

Block ids stay deterministic: `p001-bNN` on the single synthetic page.

### Format dispatch (``app/parsers/__init__.py``)

`parse_document(path)` is the single ingestion entry point: `.pdf` ->
`parse_pdf`, `.docx` -> `parse_docx`, `.doc` -> explicit error asking the user
to re-save as DOCX, anything else -> `unsupported file type`.

### Normalization (``app/preprocessing/text.py``)

`normalize_text` is pure and idempotent; `normalize_document` copies the
`ParsedDocument` with every block (and the title) normalized, dropping blocks
that collapse to empty and adding a warning when it drops any. Rules:

- **NFKC**: ligatures (`ﬁ` -> `fi`), full-width, circled numbers.
- **Quote/dash folding**: curly quotes -> ASCII quotes; en/em/hyphen dashes ->
  hyphen; ellipsis -> `...`; NBSP/thin-space -> space; soft hyphen removed.
- **Zero-width** (incl. BOM/ZWJ) removed; control characters -> space;
  in-block whitespace collapsed to single spaces.
- **No case folding, lemmatization, or stopwords** — that is retrieval policy
  (Day 4-7), and it would corrupt the displayed citation quotes.

## Day 1 notes (now covered)

The flat-hierarchy and line-level-table limitations listed above still apply
to PDF parsing; DOCX adds its own: only styled/bold headings are detected, and
there are no page numbers to cite (sections cite via heading path instead).

