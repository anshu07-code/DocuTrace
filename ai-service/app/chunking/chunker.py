"""ParsedDocument -> list[Chunk].

Three strategies share one loop:
- fixed: greedy fill to the token target; oversized blocks are cut by token
  windows (the baseline).
- recursive: same budget, but oversized blocks split at sentence boundaries
  first, falling back to token windows for a runaway sentence.
- structure (default for PDF): a heading is a hard boundary; a chunk never
  crosses a section and carries heading_path ("3. Policy > 3.9 ...").

Invariants:
- one document, contiguous page range per chunk;
- block_ids trace every chunk back to parsed blocks;
- chunk ids and ordinals are deterministic for one input and mode.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Literal

from app.chunking.tokens import count_tokens, token_windows
from app.core.config import settings
from app.schemas import Chunk, ParsedDocument, TextBlock

__all__ = ["ChunkingMode", "chunk_document"]
ChunkingMode = Literal["fixed", "recursive", "structure"]

_SENTENCE_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z0-9\u201c])")


@dataclass
class _Builder:
    # Everything the loop needs to assemble chunks, kept in one place.
    document_id: str
    mode: ChunkingMode
    target: int
    maximum: int
    overlap: int
    chunks: list[Chunk] = field(default_factory=list)
    pending: list[TextBlock] = field(default_factory=list)
    pending_tokens: int = 0
    path: list[str] = field(default_factory=list)

    def update_heading(self, block: TextBlock) -> None:
        # Heading levels form a stack: H2 replaces everything below H1.
        level = block.level or 1
        self.path = self.path[: max(0, level - 1)]
        self.path.append(block.text)

    def push(self, block: TextBlock) -> None:
        tokens = count_tokens(block.text)
        if tokens == 0:
            return

        # A single block larger than the hard max can never fit: flush, split.
        if tokens > self.maximum:
            self.flush(carry=False)
            for piece in self._split(block.text):
                piece_tokens = count_tokens(piece)
                if piece_tokens == 0:
                    continue
                # A piece is its own chunk; reuse the source block id.
                self.pending = [block.model_copy(update={"text": piece})]
                self.pending_tokens = piece_tokens
                self.flush(carry=False)
            return

        # Normal case: close the chunk before it goes over target.
        if self.pending and self.pending_tokens + tokens > self.target:
            self.flush()
        self.pending.append(block)
        self.pending_tokens += tokens

    def _split(self, text: str) -> list[str]:
        if self.mode == "recursive":
            return _split_recursive(text, self.target, self.maximum)
        return token_windows(text, size=self.target)

    def flush(self, *, carry: bool = True) -> None:
        if not self.pending:
            return
        used = self.pending

        # Join with newlines: paragraph boundaries stay readable in citations.
        text = "\n".join(block.text for block in used)
        tokens = count_tokens(text)
        if tokens == 0:
            self.pending = []
            self.pending_tokens = 0
            return

        ordinal = len(self.chunks)
        self.chunks.append(
            Chunk(
                chunk_id=f"{self.document_id}:c{ordinal:04d}",
                document_id=self.document_id,
                ordinal=ordinal,
                text=text,
                token_count=tokens,
                page_start=min(block.page_no for block in used),
                page_end=max(block.page_no for block in used),
                heading_path=tuple(self.path),
                block_ids=tuple(dict.fromkeys(block.block_id for block in used)),
            )
        )

        self.pending = []
        self.pending_tokens = 0
        if not (carry and self.overlap > 0):
            return

        # Overlap: carry the trailing blocks that fit in the overlap budget.
        tail: list[TextBlock] = []
        tail_tokens = 0
        for block in reversed(used):
            block_tokens = count_tokens(block.text)
            if tail_tokens + block_tokens > self.overlap:
                break
            tail.insert(0, block)
            tail_tokens += block_tokens
        self.pending = tail
        self.pending_tokens = tail_tokens


def _split_recursive(text: str, target: int, maximum: int) -> list[str]:
    sentences = [part.strip() for part in _SENTENCE_RE.split(text) if part.strip()]
    pieces: list[str] = []
    current: list[str] = []
    current_tokens = 0
    for sentence in sentences:
        sentence_tokens = count_tokens(sentence)

        # A single sentence larger than max: hard token windows, then continue.
        if sentence_tokens > maximum:
            if current:
                pieces.append(" ".join(current))
                current = []
                current_tokens = 0
            pieces.extend(token_windows(sentence, size=target))
            continue

        if current and current_tokens + sentence_tokens > target:
            pieces.append(" ".join(current))
            current = []
            current_tokens = 0
        current.append(sentence)
        current_tokens += sentence_tokens

    if current:
        pieces.append(" ".join(current))
    return pieces


def chunk_document(
    document: ParsedDocument,
    *,
    mode: ChunkingMode = "structure",
    target_tokens: int | None = None,
    max_tokens: int | None = None,
    overlap_tokens: int | None = None,
) -> list[Chunk]:
    target = settings.chunk_target_tokens if target_tokens is None else target_tokens
    maximum = settings.chunk_max_tokens if max_tokens is None else max_tokens
    overlap = settings.chunk_overlap_tokens if overlap_tokens is None else overlap_tokens
    if not (0 <= overlap < target <= maximum):
        raise ValueError("require 0 <= overlap < target <= max_tokens")

    builder = _Builder(
        document_id=document.document_id,
        mode=mode,
        target=target,
        maximum=maximum,
        overlap=overlap,
    )
    for page in document.pages:
        if page.is_toc:
            continue
        for block in page.blocks:
            if block.kind in {"header", "footer", "title"}:
                continue
            if mode == "structure" and block.kind == "heading":
                builder.flush(carry=False)  # close the previous section
                builder.update_heading(block)
                continue
            builder.push(block)
    builder.flush(carry=False)
    return builder.chunks
