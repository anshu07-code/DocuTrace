"""Token counting with embedding model's own tokenizer
- The tokenizer is expensive, so it is built once per process.
- No BGE query prefix here: the prefix belongs to queries only, never to
  document chunks.
"""

from __future__ import annotations

from functools import lru_cache

from transformers import AutoTokenizer

from app.core.config import settings

__all__ = ["count_tokens", "token_windows"]


@lru_cache(maxsize=1)
def _tokenizer():
    """Return a tokenizer for the embedding model, cached for speed."""
    return AutoTokenizer.from_pretrained(settings.embedding_model, use_fast=True)


def count_tokens(text: str) -> int:
    """Count tokens in a string using the embedding model's tokenizer."""
    if not text.strip():
        return 0
    tokenizer = _tokenizer()
    return len(tokenizer.backend_tokenizer.encode(text, add_special_tokens=False).ids)


def token_windows(text: str, *, size: int) -> list[str]:
    """Split text into non-overlapping windows of tokens, returning the text of each window.

    Each window is a string containing at most `size` tokens. Windows overlap by
    half their size (i.e., the second half of one window is the first half of the
    next). The last window may be smaller than `size` if there are not enough
    tokens remaining.

    Args:
        text: The input text to split into token windows.
        size: The maximum number of tokens in each window.
    """
    if size <= 0:
        raise ValueError(f"size must be positive, got {size}")
    offsets = _tokenizer().backend_tokenizer.encode(text, add_special_tokens=False).offsets
    windows: list[str] = []
    for start in range(0, len(offsets), size):
        window = offsets[start : start + size]
        piece = text[window[0][0] : window[-1][1]].strip()
        if piece:
            windows.append(piece)

    return windows
