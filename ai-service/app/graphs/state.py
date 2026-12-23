from __future__ import annotations

from typing import TypedDict

from app.generation.generator import GeneratedAnswer
from app.schemas import AccessScope, RetrievedChunk


class RagState(TypedDict, total=False):
    """State of a RAG retrieval and generation operation."""

    question: str
    scope: AccessScope
    top_k: int
    hits: list[RetrievedChunk]
    sufficient: bool
    answer: GeneratedAnswer
