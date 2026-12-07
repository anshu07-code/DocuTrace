"""Data contracts shared by every stage of the pipeline.

Flow::

    parser -> ParsedDocument -> chunker -> Chunk
           -> embedder/index -> RetrievedChunk -> generator -> GroundedAnswer

Models carry data and enforce *structural* invariants. Business policy (for
example "a non-abstained answer must cite something") lives in the pipeline,
where it can fall back to abstention instead of raising an exception.
"""

from __future__ import annotations

from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

__all__ = [
    "AccessScope",
    "BBox",
    "BlockKind",
    "Chunk",
    "Citation",
    "GroundedAnswer",
    "Page",
    "ParsedDocument",
    "RetrievedChunk",
    "Schema",
    "TextBlock",
]


BlockKind = Literal[
    "title",
    "heading",
    "paragraph",
    "table",
    "list",
    "header",
    "footer",
]


class Schema(BaseModel):
    """Base contract: frozen, and strict about unknown fields."""

    model_config = ConfigDict(frozen=True, extra="forbid")


def _require_text(value: str, name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{name} must not be blank")
    return cleaned


def _clean_heading_path(value: tuple[str, ...]) -> tuple[str, ...]:
    cleaned = tuple(item.strip() for item in value)
    if any(not item for item in cleaned):
        raise ValueError("heading_path entries must not be blank")
    return cleaned


def _require_ordered_pages(page_start: int, page_end: int) -> None:
    if page_end < page_start:
        raise ValueError("page_end must be >= page_start")


class BBox(Schema):
    """Rectangle in PDF points, origin at the top-left of the page."""

    x0: float
    y0: float
    x1: float
    y1: float

    @model_validator(mode="after")
    def _ordered(self) -> Self:
        if self.x1 < self.x0 or self.y1 < self.y0:
            raise ValueError("bbox must satisfy x0 <= x1 and y0 <= y1")
        return self


class TextBlock(Schema):
    """One classified piece of a page, after line merging.

    ``kind`` is decided by the parser; ``level`` is only meaningful for
    headings (1 = section, 2 = subsection, 3 = sub-subsection).
    """

    block_id: str = Field(min_length=1)
    page_no: int = Field(ge=1)
    kind: BlockKind
    text: str
    bbox: BBox
    level: int | None = Field(default=None, ge=1, le=3)

    @field_validator("text")
    @classmethod
    def _text_not_blank(cls, value: str) -> str:
        return _require_text(value, "text")

    @model_validator(mode="after")
    def _level_matches_kind(self) -> Self:
        if self.kind == "heading" and self.level is None:
            raise ValueError("heading blocks require a level (1-3)")
        if self.kind != "heading" and self.level is not None:
            raise ValueError("only heading blocks may set level")
        return self


class Page(Schema):
    """One PDF page, or the single synthetic page of a DOCX.

    Dimensions are in PDF points. DOCX has no page grid, so it uses
    ``width == height == 0.0``; the header/footer and column rules therefore
    never fire for DOCX, which is exactly what we want.
    """

    page_no: int = Field(ge=1)
    width: float = Field(ge=0)
    height: float = Field(ge=0)
    is_toc: bool = False
    blocks: tuple[TextBlock, ...] = ()

    @model_validator(mode="after")
    def _blocks_match_page(self) -> Self:
        for block in self.blocks:
            if block.page_no != self.page_no:
                raise ValueError(
                    f"block {block.block_id!r} belongs to page {block.page_no}, not {self.page_no}"
                )
        return self


class ParsedDocument(Schema):
    """The parser's complete output for one file.

    ``document_id`` is assigned by the caller (the CLI on Day 1, the backend
    later). ``warnings`` records non-fatal findings such as an unreadable font
    on page 12, so they are not silently lost.
    """

    document_id: str = Field(min_length=1)
    source_path: str = Field(min_length=1)
    title: str | None = None
    page_count: int = Field(ge=1)
    pages: tuple[Page, ...] = Field(min_length=1)
    warnings: tuple[str, ...] = ()

    @model_validator(mode="after")
    def _document_is_consistent(self) -> Self:
        if self.page_count != len(self.pages):
            raise ValueError(
                f"page_count={self.page_count} but {len(self.pages)} pages were supplied"
            )
        if [page.page_no for page in self.pages] != list(range(1, self.page_count + 1)):
            raise ValueError("pages must be ordered 1..page_count with no gaps")

        block_ids = [block.block_id for page in self.pages for block in page.blocks]
        if len(block_ids) != len(set(block_ids)):
            raise ValueError("block_id values must be unique within a document")

        title_blocks = [
            block for page in self.pages for block in page.blocks if block.kind == "title"
        ]
        if len(title_blocks) > 1:
            raise ValueError("a document may contain at most one title block")
        return self


class Chunk(Schema):
    """A retrieval unit produced from consecutive blocks.

    ``block_ids`` keeps traceability back to the parsed page, which is what
    makes page-level citations and debugging possible. ``heading_path`` is the
    section breadcrumb, ordered outermost to innermost.
    """

    chunk_id: str = Field(min_length=1)
    document_id: str = Field(min_length=1)
    ordinal: int = Field(ge=0)
    text: str
    token_count: int = Field(gt=0)
    page_start: int = Field(ge=1)
    page_end: int = Field(ge=1)
    heading_path: tuple[str, ...] = ()
    block_ids: tuple[str, ...] = Field(min_length=1)

    @field_validator("text")
    @classmethod
    def _text_not_blank(cls, value: str) -> str:
        return _require_text(value, "chunk text")

    @field_validator("heading_path")
    @classmethod
    def _heading_path_clean(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        return _clean_heading_path(value)

    @model_validator(mode="after")
    def _ranges_are_usable(self) -> Self:
        _require_ordered_pages(self.page_start, self.page_end)
        if len(set(self.block_ids)) != len(self.block_ids):
            raise ValueError("block_ids must be unique within a chunk")
        return self


class RetrievedChunk(Chunk):
    """A chunk plus its score and 1-based rank for one search call."""

    score: float = Field(allow_inf_nan=False)
    rank: int = Field(ge=1)


class AccessScope(Schema):
    """The documents a caller is allowed to search.

    Computed by the backend; the AI service only enforces it. Empty
    ``document_ids`` means deny-all — a valid state (a user may have access to
    nothing) that must return zero results rather than everything.
    ``allow_all`` exists for local development and must never be set by the
    backend in production.
    """

    tenant_id: str = Field(min_length=1)
    user_id: str = Field(min_length=1)
    document_ids: frozenset[str] = frozenset()
    allow_all: bool = False

    @model_validator(mode="after")
    def _allow_all_is_exclusive(self) -> Self:
        if self.allow_all and self.document_ids:
            raise ValueError("allow_all=True cannot be combined with document_ids")
        return self

    @property
    def is_deny_all(self) -> bool:
        return not self.allow_all and not self.document_ids

    def allows(self, document_id: str) -> bool:
        return self.allow_all or document_id in self.document_ids


class Citation(Schema):
    """Immutable snapshot of the evidence behind an answer.

    The backend stores this on the message, so it must stay readable after the
    source document is updated or deleted. ``quote`` is the exact text shown to
    the user; page numbers may drift across versions, the quote does not.
    """

    document_id: str = Field(min_length=1)
    document_version_id: str | None = None
    document_title: str | None = None
    chunk_id: str = Field(min_length=1)
    page_start: int = Field(ge=1)
    page_end: int = Field(ge=1)
    quote: str
    heading_path: tuple[str, ...] = ()

    @field_validator("quote")
    @classmethod
    def _quote_not_blank(cls, value: str) -> str:
        return _require_text(value, "quote")

    @field_validator("heading_path")
    @classmethod
    def _heading_path_clean(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        return _clean_heading_path(value)

    @model_validator(mode="after")
    def _page_range(self) -> Self:
        _require_ordered_pages(self.page_start, self.page_end)
        return self


class GroundedAnswer(Schema):
    """The generator's output. Shape only; citation policy is enforced in the graph."""

    answer: str
    citations: tuple[Citation, ...] = ()
    abstained: bool = False
    generator_model: str | None = None

    @field_validator("answer")
    @classmethod
    def _answer_not_blank(cls, value: str) -> str:
        return _require_text(value, "answer")
