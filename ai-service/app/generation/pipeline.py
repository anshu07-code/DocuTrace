"""baseline_v0 pipeline: retrieve -> augment -> generate."""

from __future__ import annotations

from typing import Protocol

from app.core.config import settings
from app.generation.generator import (
    ABSTAIN_TEXT,
    AnswerGenerator,
    GeminiGenerator,
    GeneratedAnswer,
)
from app.schemas import AccessScope, RetrievedChunk


class SearchIndex(Protocol):
    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]: ...


def answer_question(
    index: SearchIndex,
    question: str,
    scope: AccessScope,
    *,
    top_k: int = 4,
    generator: AnswerGenerator | None = None,
) -> GeneratedAnswer:
    """Run one grounded answer. Retrieval is always scope-filtered."""
    cleaned = question.strip()
    if not cleaned:
        raise ValueError("question must not be blank")

    hits = index.search(cleaned, scope, top_k=top_k)
    if not hits:
        return GeneratedAnswer(
            text=ABSTAIN_TEXT,
            citations=(),
            evidence=(),
            model=settings.gemini_model,
            abstained=True,
        )

    active = generator or GeminiGenerator()
    return active.answer(cleaned, hits)
