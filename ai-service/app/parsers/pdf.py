"""PDF -> :class:`ParsedDocument`.

The parser is deliberately mechanical and inspectable: it extracts lines,
merges visual lines back into paragraphs, labels each block (title, heading,
paragraph, table, list, header, footer), and records anything suspicious in
``warnings``. It does not normalise prose, chunk, or interpret meaning - those
are later stages.

Two details matter more than they look:

* PyMuPDF sometimes puts a heading line and the following body lines in one
  block. Extracting at line level, rather than classifying whole blocks, stops
  an entire section from being labelled as its heading.
* Microsoft Word often uses a hanging indent: the first line of a numbered
  paragraph starts at the left margin, continuations start ~42 pt to the right.
  A merge rule that only accepts identical left edges splits those paragraphs
  in half. ``_can_merge`` accepts that indentation pattern explicitly.

Reading order on multi-column pages is not resolved here (Day 2). Lines from
different columns are never merged because merging requires compatible
horizontal geometry, and such pages are reported as warnings.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path
from typing import Literal

import pymupdf

from app.schemas import BBox, Page, ParsedDocument, TextBlock

__all__ = ["parse_pdf"]

EdgeKind = Literal["header", "footer"]

_TOP_BAND = 0.12
_BOTTOM_BAND = 0.88
_REPEAT_MIN_PAGES = 3
_REPEAT_FRACTION = 0.2
_HEADING_SIZE_RATIO = 1.18
_TITLE_SIZE_RATIO = 1.45

_MONTHS = "January|February|March|April|May|June|July|August|September|October|November|December"
_DATE_RE = re.compile(
    rf"^(?:(?:revised|updated|effective|issued|version|draft)\s+)?(?:{_MONTHS})\s+\d{{4}}$",
    re.IGNORECASE,
)
_PAGE_NUMBER_RE = re.compile(
    r"^(?:page\s*)?\d{1,4}(?:\s*(?:of|/)\s*\d{1,4})?$",
    re.IGNORECASE,
)
_NUMBER_RE = re.compile(r"^(\d+(?:\.\d+)*)\.?(?:\s+|(?=[A-Za-z]))")
_BULLET_RE = re.compile(
    r"^(?:[\u2022\u00b7\u25aa\u25e6\u2023\u2219]\s+|[-–—*]\s+|\d+[.)]\s+|[a-z][.)]\s+)"
)
_BULLET_MARKERS = frozenset({"•", "·", "▪", "◦", "‣", "∙", "-", "–", "—", "*"})
_CAPTION_RE = re.compile(r"^(?:table|figure|chart|exhibit)\s+\d", re.IGNORECASE)
_TOC_LEADER_RE = re.compile(r"\.{3,}\s*\d{1,4}\s*$")
_TOC_TITLE_RE = re.compile(
    r"^(?:table of contents|contents|list of tables|list of figures)$",
    re.IGNORECASE,
)
_TITLE_EXCLUDE_RE = re.compile(r"^(?:arxiv|doi|https?://|isbn)\b", re.IGNORECASE)
_AFFILIATION_RE = re.compile(r"[\u2217\u2020\u2021\u00a7\u00b6@]")


@dataclass
class _Line:
    page_no: int
    text: str
    bbox: tuple[float, float, float, float]
    size: float
    chars: int
    bold_chars: int
    edge: EdgeKind | None = None
    in_table: bool = False
    gap_before: float | None = None
    first_on_page: bool = False

    @property
    def x0(self) -> float:
        return self.bbox[0]

    @property
    def y0(self) -> float:
        return self.bbox[1]

    @property
    def x1(self) -> float:
        return self.bbox[2]

    @property
    def y1(self) -> float:
        return self.bbox[3]

    @property
    def bold_ratio(self) -> float:
        return self.bold_chars / self.chars if self.chars else 0.0


@dataclass
class _Merged:
    page_no: int
    text: str
    bbox: tuple[float, float, float, float]
    size: float
    chars: int
    bold_chars: int
    line_count: int
    edge: EdgeKind | None = None
    in_table: bool = False
    gap_before: float | None = None
    first_on_page: bool = False

    @property
    def x0(self) -> float:
        return self.bbox[0]

    @property
    def y0(self) -> float:
        return self.bbox[1]

    @property
    def x1(self) -> float:
        return self.bbox[2]

    @property
    def y1(self) -> float:
        return self.bbox[3]

    @property
    def bold_ratio(self) -> float:
        return self.bold_chars / self.chars if self.chars else 0.0


@dataclass
class _PageData:
    page_no: int
    width: float
    height: float
    lines: list[_Line] = field(default_factory=list)
    table_boxes: tuple[tuple[float, float, float, float], ...] = ()
    is_toc: bool = False


def _is_horizontal(direction: object) -> bool:
    if not isinstance(direction, (tuple, list)) or len(direction) != 2:
        return True
    return abs(float(direction[0]) - 1.0) <= 0.01 and abs(float(direction[1])) <= 0.01


def _is_bold(span: dict[str, object]) -> bool:
    flags = int(span.get("flags", 0))  # type: ignore[arg-type]
    if flags & 16:
        return True
    font = str(span.get("font", "")).lower()
    return any(name in font for name in ("bold", "black", "heavy", "semibold"))


def _normalise_edge_text(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"\d+", "#", text.lower())).strip()


def _centre_x(line: _Line | _Merged) -> float:
    return (line.x0 + line.x1) / 2


def _is_all_caps(text: str) -> bool:
    letters = [char for char in text if char.isalpha()]
    if len(letters) < 3:
        return False
    return sum(char.isupper() for char in letters) / len(letters) >= 0.9


def _heading_level(text: str) -> int:
    match = _NUMBER_RE.match(text)
    if match is None:
        return 1
    return min(3, match.group(1).count(".") + 1)


def _join_lines(parts: list[str]) -> str:
    joined = parts[0]
    for part in parts[1:]:
        if joined.endswith("-") and part[:1].islower():
            joined = joined[:-1] + part
        else:
            joined = f"{joined} {part}"
    return joined


def _format_page_ranges(pages: list[int]) -> str:
    if not pages:
        return ""
    ordered = sorted(set(pages))
    ranges: list[str] = []
    start = previous = ordered[0]
    for page in ordered[1:]:
        if page == previous + 1:
            previous = page
            continue
        ranges.append(f"{start}" if start == previous else f"{start}-{previous}")
        start = previous = page
    ranges.append(f"{start}" if start == previous else f"{start}-{previous}")
    return ", ".join(ranges)


def _line_is_heading(line: _Line, body_size: float) -> bool:
    """Cheap heading test used to stop paragraphs swallowing headings.

    It is intentionally close to the final classifier, but it cannot use
    whitespace context (``gap_before``) because merging happens first.
    """
    text = line.text
    if not text or len(text) > 200:
        return False
    if _DATE_RE.match(text) or _CAPTION_RE.match(text) or _AFFILIATION_RE.search(text):
        return False

    numbered = _NUMBER_RE.match(text) is not None
    if "?" in text and not numbered:
        return False
    if text.endswith(".") and not numbered:
        return False
    if text.endswith(":") and not numbered:
        return False

    all_caps = _is_all_caps(text)

    if line.size >= body_size * _HEADING_SIZE_RATIO:
        if line.bold_ratio >= 0.5 or all_caps or numbered or len(text) <= 40:
            return True

    if line.bold_ratio >= 0.85 and line.size >= body_size * 0.98 and len(text) <= 180:
        return numbered or all_caps or len(text) <= 40

    return False


def _can_merge(previous: _Line, current: _Line, body_size: float) -> bool:
    gap = current.y0 - previous.y1
    if gap < -0.5 or gap > max(3.0, 0.8 * body_size):
        return False

    both_bold = previous.bold_ratio >= 0.85 and current.bold_ratio >= 0.85
    left_aligned = abs(current.x0 - previous.x0) <= 2.5
    same_centre = abs(_centre_x(current) - _centre_x(previous)) <= 3.0
    right_aligned = abs(current.x1 - previous.x1) <= 2.5
    hanging_indent = 0 < current.x0 - previous.x0 <= 60

    if not (left_aligned or same_centre or right_aligned or hanging_indent):
        return False

    low, high = sorted((previous.size, current.size))
    if low <= 0 or high / low >= 1.25:
        return False

    if previous.edge is not None or current.edge is not None:
        return False
    if previous.in_table or current.in_table:
        return False

    previous_heading = _line_is_heading(previous, body_size)
    current_heading = _line_is_heading(current, body_size)
    if previous_heading == current_heading:
        return True
    return both_bold


def _merge_lines(lines: list[_Line], body_size: float) -> list[_Merged]:
    blocks: list[_Merged] = []
    current: list[_Line] = []

    def flush() -> None:
        if not current:
            return
        size_chars: Counter[float] = Counter()
        for line in current:
            size_chars[line.size] += line.chars
        size = max(size_chars.items(), key=lambda item: item[1])[0]
        text = _join_lines([line.text for line in current])
        bbox = (
            min(line.bbox[0] for line in current),
            min(line.bbox[1] for line in current),
            max(line.bbox[2] for line in current),
            max(line.bbox[3] for line in current),
        )
        blocks.append(
            _Merged(
                page_no=current[0].page_no,
                text=text,
                bbox=bbox,
                size=size,
                chars=sum(line.chars for line in current),
                bold_chars=sum(line.bold_chars for line in current),
                line_count=len(current),
                edge=current[0].edge,
                in_table=any(line.in_table for line in current),
            )
        )
        current.clear()

    for line in lines:
        if line.edge is not None:
            flush()
            current = [line]
            flush()
            continue
        if current and _can_merge(current[-1], line, body_size):
            current.append(line)
        else:
            flush()
            current = [line]
    flush()

    previous_content: _Merged | None = None
    for block in blocks:
        if block.edge is not None:
            continue
        block.gap_before = None if previous_content is None else block.y0 - previous_content.y1
        block.first_on_page = previous_content is None
        previous_content = block

    return blocks


def _find_table_boxes(
    page: pymupdf.Page,
    page_no: int,
    warnings: list[str],
) -> tuple[tuple[float, float, float, float], ...]:
    try:
        finder = page.find_tables()
    except Exception as exc:  # pragma: no cover - depends on malformed PDFs
        warnings.append(f"page {page_no}: table detection failed ({type(exc).__name__})")
        return ()

    boxes: list[tuple[float, float, float, float]] = []
    for table in finder.tables:
        box = tuple(float(value) for value in table.bbox)
        if len(box) == 4:
            boxes.append(box)
    return tuple(boxes)


def _inside_any(
    x: float,
    y: float,
    boxes: tuple[tuple[float, float, float, float], ...],
) -> bool:
    return any(x0 <= x <= x1 and y0 <= y <= y1 for x0, y0, x1, y1 in boxes)


def _extract_page(
    page: pymupdf.Page,
    page_no: int,
    *,
    detect_tables: bool,
    size_chars: Counter[float],
    warnings: list[str],
) -> tuple[_PageData, int]:
    table_boxes = _find_table_boxes(page, page_no, warnings) if detect_tables else ()
    lines: list[_Line] = []
    rotated = 0

    for block in page.get_text("dict").get("blocks", []):
        if block.get("type") != 0:
            continue
        for line in block.get("lines", []):
            if not _is_horizontal(line.get("dir", (1.0, 0.0))):
                rotated += 1
                continue
            raw_spans = line.get("spans", [])
            if not raw_spans:
                continue
            text = re.sub(r"\s+", " ", "".join(span.get("text", "") for span in raw_spans)).strip()
            if not text:
                continue
            spans = [span for span in raw_spans if span.get("text", "").strip()]

            line_sizes: Counter[float] = Counter()
            chars = 0
            bold_chars = 0
            for span in spans:
                span_text = span["text"]
                span_size = round(float(span["size"]), 1)
                line_sizes[span_size] += len(span_text)
                chars += len(span_text)
                if _is_bold(span):
                    bold_chars += len(span_text)
                size_chars[span_size] += len(span_text)

            size = max(line_sizes.items(), key=lambda item: item[1])[0]
            bbox = tuple(float(value) for value in line["bbox"])
            centre_x = (bbox[0] + bbox[2]) / 2
            centre_y = (bbox[1] + bbox[3]) / 2
            lines.append(
                _Line(
                    page_no=page_no,
                    text=text,
                    bbox=bbox,
                    size=size,
                    chars=chars,
                    bold_chars=bold_chars,
                    in_table=_inside_any(centre_x, centre_y, table_boxes),
                )
            )

    lines.sort(key=lambda item: (round(item.bbox[1], 1), round(item.bbox[0], 1)))
    toc_hits = sum(1 for line in lines if _TOC_LEADER_RE.search(line.text))
    is_toc = (len(lines) >= 4 and toc_hits >= 4 and toc_hits >= 0.2 * len(lines)) or any(
        _TOC_TITLE_RE.match(line.text.strip()) for line in lines
    )

    return (
        _PageData(
            page_no=page_no,
            width=float(page.rect.width),
            height=float(page.rect.height),
            lines=lines,
            table_boxes=table_boxes,
            is_toc=is_toc,
        ),
        rotated,
    )


def _mark_edge_lines(pages: list[_PageData]) -> None:
    counts: Counter[str] = Counter()
    for page in pages:
        for line in page.lines:
            if _edge_band(line, page.height) is None:
                continue
            counts[_normalise_edge_text(line.text)] += 1

    threshold = max(_REPEAT_MIN_PAGES, math.ceil(_REPEAT_FRACTION * len(pages)))
    for page in pages:
        for line in page.lines:
            band = _edge_band(line, page.height)
            if band is None:
                continue
            repeated = counts[_normalise_edge_text(line.text)] >= threshold
            if _PAGE_NUMBER_RE.match(line.text) or repeated:
                line.edge = band


def _edge_band(line: _Line, page_height: float) -> EdgeKind | None:
    centre_y = (line.bbox[1] + line.bbox[3]) / 2
    if centre_y <= _TOP_BAND * page_height:
        return "header"
    if centre_y >= _BOTTOM_BAND * page_height:
        return "footer"
    return None


def _attach_bullet_markers(lines: list[_Line]) -> list[_Line]:
    """Fold standalone bullet glyphs into the list item they belong to."""
    if not lines:
        return lines

    consumed: set[int] = set()
    for index, marker in enumerate(lines):
        if index in consumed or marker.text not in _BULLET_MARKERS:
            continue

        marker_height = marker.y1 - marker.y0
        best = -1
        best_gap = float("inf")
        for candidate_index, candidate in enumerate(lines):
            if candidate_index == index or candidate_index in consumed:
                continue
            if any(char.isalnum() for char in candidate.text) is False:
                continue
            overlap = min(marker.y1, candidate.y1) - max(marker.y0, candidate.y0)
            candidate_height = candidate.y1 - candidate.y0
            if overlap < 0.5 * min(marker_height, candidate_height):
                continue
            gap = candidate.x0 - marker.x1
            if gap < -1.0 or gap > 30.0 or candidate.x0 <= marker.x0:
                continue
            if gap < best_gap:
                best = candidate_index
                best_gap = gap

        if best >= 0:
            lines[best].text = f"• {lines[best].text}"
            consumed.add(index)

    return [line for index, line in enumerate(lines) if index not in consumed]


def _merge_row_fragments(lines: list[_Line], page_width: float) -> list[_Line]:
    """Join fragments that share a visual row.

    PyMuPDF sometimes emits ``"1."`` and ``"Framing Risk"`` as separate lines
    even though they print on the same baseline. Without this step a numbered
    heading becomes a bare number plus a detached title.

    Fragments on opposite sides of the page centre are never joined: that is a
    column gutter, not a split heading.
    """
    if not lines:
        return lines

    centre = page_width / 2
    merged: list[_Line] = []
    for line in sorted(lines, key=lambda item: (round(item.y0, 1), item.x0)):
        target: _Line | None = None
        for candidate in reversed(merged):
            if candidate.y1 < line.y0 - 1.0:
                continue
            if candidate.in_table or line.in_table:
                continue

            candidate_on_left = candidate.x1 <= centre + 5.0
            line_on_right = line.x0 >= centre - 5.0
            candidate_on_right = candidate.x0 >= centre - 5.0
            line_on_left = line.x1 <= centre + 5.0
            if (candidate_on_left and line_on_right) or (candidate_on_right and line_on_left):
                continue

            candidate_height = candidate.y1 - candidate.y0
            line_height = line.y1 - line.y0
            overlap = min(candidate.y1, line.y1) - max(candidate.y0, line.y0)
            if overlap < 0.5 * min(candidate_height, line_height):
                continue

            gap = line.x0 - candidate.x1
            if gap < -1.0 or gap > 40.0:
                continue

            low, high = sorted((candidate.size, line.size))
            if low <= 0 or high / low >= 1.25:
                continue

            target = candidate
            break

        if target is None:
            merged.append(line)
            continue

        target.text = f"{target.text} {line.text}".strip()
        target.bbox = (
            target.x0,
            min(target.y0, line.y0),
            max(target.x1, line.x1),
            max(target.y1, line.y1),
        )
        target.chars += line.chars
        target.bold_chars += line.bold_chars

    return sorted(merged, key=lambda item: (round(item.y0, 1), item.x0))


def _title_text_ok(text: str) -> bool:
    if len(text) < 3 or not any(char.isalpha() for char in text):
        return False
    if _DATE_RE.match(text) or _TITLE_EXCLUDE_RE.match(text):
        return False
    return "©" not in text


def _pick_title(blocks: list[_Merged], body_size: float) -> _Merged | None:
    candidates = [
        block
        for block in blocks
        if block.page_no == 1
        and block.edge is None
        and not block.in_table
        and block.size >= body_size * _TITLE_SIZE_RATIO
        and _title_text_ok(block.text)
    ]
    if not candidates:
        return None
    return max(candidates, key=lambda block: (block.size, -block.y0))


def _is_heading_block(block: _Merged, body_size: float) -> bool:
    if not _line_is_heading(block, body_size):  # type: ignore[arg-type]
        return False

    text = block.text
    numbered = _NUMBER_RE.match(text) is not None
    all_caps = _is_all_caps(text)

    if block.size >= body_size * _HEADING_SIZE_RATIO:
        if block.bold_ratio >= 0.5 or all_caps or numbered or len(text) <= 40:
            return True

    if block.bold_ratio >= 0.85 and block.size >= body_size * 0.98 and len(text) <= 180:
        if numbered or all_caps:
            return True
        if block.first_on_page:
            return True
        if block.gap_before is not None and block.gap_before >= 0.9 * body_size:
            return True

    return False


def _is_list(text: str) -> bool:
    return _BULLET_RE.match(text) is not None


def _normalise_for_compare(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip().lower()


def _classify(
    block: _Merged,
    body_size: float,
    title: _Merged | None,
) -> tuple[str, int | None]:
    if block.edge is not None:
        return block.edge, None
    if block is title:
        return "title", None
    if title is not None and _normalise_for_compare(block.text) == _normalise_for_compare(
        title.text
    ):
        return "paragraph", None
    if block.in_table:
        return "table", None
    if _is_heading_block(block, body_size):
        return "heading", _heading_level(block.text)
    if _is_list(block.text):
        return "list", None
    return "paragraph", None


def parse_pdf(
    path: str | Path,
    *,
    document_id: str | None = None,
    detect_tables: bool = True,
) -> ParsedDocument:
    """Parse ``path`` into the pipeline's document contract.

    ``detect_tables`` costs roughly 0.3 s/page on table-heavy files but stops
    table headers from masquerading as section headings. Disable it for fast
    iteration; the output is still valid, just noisier.
    """
    source = Path(path)
    if not source.is_file():
        raise FileNotFoundError(f"PDF not found: {source}")
    if source.suffix.lower() != ".pdf":
        raise ValueError(f"not a PDF file: {source}")

    doc_id = document_id or source.stem
    if not doc_id.strip():
        raise ValueError("document_id must not be blank")

    warnings: list[str] = []
    size_chars: Counter[float] = Counter()
    pages: list[_PageData] = []
    rotated_total = 0

    with pymupdf.open(source) as document:
        if document.needs_pass:
            raise ValueError(f"PDF is encrypted: {source}")
        if document.page_count == 0:
            raise ValueError(f"PDF has no pages: {source}")

        for page in document:
            page_data, rotated = _extract_page(
                page,
                page.number + 1,
                detect_tables=detect_tables,
                size_chars=size_chars,
                warnings=warnings,
            )
            pages.append(page_data)
            rotated_total += rotated
            if not page_data.lines:
                warnings.append(
                    f"page {page_data.page_no}: no extractable text (possible scanned page)"
                )

    body_size = max(size_chars.items(), key=lambda item: item[1])[0] if size_chars else 10.0

    for page_data in pages:
        page_data.lines = _attach_bullet_markers(page_data.lines)
        page_data.lines = _merge_row_fragments(page_data.lines, page_data.width)

    _mark_edge_lines(pages)

    merged_by_page = [_merge_lines(page.lines, body_size) for page in pages]
    all_blocks = [block for blocks in merged_by_page for block in blocks]
    title = _pick_title(all_blocks, body_size)

    parsed_pages: list[Page] = []
    for page_data, merged in zip(pages, merged_by_page, strict=True):
        text_blocks: list[TextBlock] = []
        for index, block in enumerate(merged, start=1):
            kind, level = _classify(block, body_size, title)
            text_blocks.append(
                TextBlock(
                    block_id=f"p{page_data.page_no:03d}-b{index:02d}",
                    page_no=page_data.page_no,
                    kind=kind,  # type: ignore[arg-type]
                    text=block.text,
                    bbox=BBox(
                        x0=block.bbox[0],
                        y0=block.bbox[1],
                        x1=block.bbox[2],
                        y1=block.bbox[3],
                    ),
                    level=level,
                )
            )

        parsed_pages.append(
            Page(
                page_no=page_data.page_no,
                width=page_data.width,
                height=page_data.height,
                is_toc=page_data.is_toc,
                blocks=tuple(text_blocks),
            )
        )

    if title is None:
        warnings.append("no title block detected on page 1")
    if rotated_total:
        warnings.append(f"skipped {rotated_total} rotated line(s); rotated text is not indexed")

    two_column = _two_column_pages(pages)
    if two_column:
        warnings.append(
            f"pages {_format_page_ranges(two_column)} look two-column; "
            "reading order may be interleaved (column-aware parsing is deferred)"
        )

    return ParsedDocument(
        document_id=doc_id,
        source_path=str(source),
        title=title.text if title is not None else None,
        page_count=len(parsed_pages),
        pages=tuple(parsed_pages),
        warnings=tuple(warnings),
    )


def _two_column_pages(pages: list[_PageData]) -> list[int]:
    """Conservative heuristic, used only for warnings."""
    suspects: list[int] = []
    for page in pages:
        if page.table_boxes:
            continue
        body_lines = [line for line in page.lines if line.edge is None and len(line.text) >= 20]
        if len(body_lines) < 10:
            continue
        left = [line for line in body_lines if _centre_x(line) < 0.45 * page.width]
        right = [line for line in body_lines if _centre_x(line) > 0.55 * page.width]
        if min(len(left), len(right)) >= 0.3 * len(body_lines):
            suspects.append(page.page_no)
    return suspects
