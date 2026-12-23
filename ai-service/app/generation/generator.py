"""Grounded answer generation for baseline_v0 (Gemini)."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Protocol

from google import genai
from google.genai import types

from app.core.config import settings
from app.generation.prompt import ABSTAIN_TEXT, SYSTEM_PROMPT, build_user_prompt
from app.schemas import Citation, RetrievedChunk

__all__ = [
    "ABSTAIN_TEXT",
    "AnswerGenerator",
    "GeneratedAnswer",
    "GenerationError",
    "GeminiGenerator",
    "extract_token_usage",
    "select_citations",
]

_CITATION_RE = re.compile(r"\[(\d+)\]")


class GenerationError(RuntimeError):
    """Gemini did not return a usable answer."""


@dataclass(frozen=True)
class GeneratedAnswer:
    text: str
    citations: tuple[Citation, ...]
    evidence: tuple[RetrievedChunk, ...]
    model: str
    abstained: bool
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


def extract_token_usage(metadata: object | None) -> tuple[int, int, int]:
    """Read Gemini usage metadata with a safe zero fallback.

    Test doubles and abstentions do not always carry provider metadata, so
    every missing/invalid value becomes 0 instead of crashing the answer path.
    """

    if metadata is None:
        return (0, 0, 0)

    def _read(name: str) -> int:
        value = getattr(metadata, name, None)
        return value if isinstance(value, int) and value >= 0 else 0

    prompt_tokens = _read("prompt_token_count")
    completion_tokens = _read("candidates_token_count")
    total_tokens = _read("total_token_count")
    if total_tokens == 0:
        total_tokens = prompt_tokens + completion_tokens
    return (prompt_tokens, completion_tokens, total_tokens)


class AnswerGenerator(Protocol):
    def answer(self, question: str, hits: list[RetrievedChunk]) -> GeneratedAnswer: ...


def select_citations(text: str, hits: list[RetrievedChunk]) -> tuple[Citation, ...]:
    ordered: list[int] = []
    for match in _CITATION_RE.finditer(text):
        number = int(match.group(1))
        if 1 <= number <= len(hits) and number not in ordered:
            ordered.append(number)

    citations: list[Citation] = []
    for number in ordered:
        hit = hits[number - 1]
        citations.append(
            Citation(
                document_id=hit.document_id,
                chunk_id=hit.chunk_id,
                page_start=hit.page_start,
                page_end=hit.page_end,
                quote=hit.text,
                heading_path=hit.heading_path,
            )
        )
    return tuple(citations)


class GeminiGenerator:
    def __init__(self, client: genai.Client | None = None) -> None:
        if client is None:
            if settings.gemini_api_key is None:
                raise GenerationError("GEMINI_API_KEY is not set")
            client = genai.Client(api_key=settings.gemini_api_key.get_secret_value())
        self._client = client
        self._model = settings.gemini_model

    def answer(self, question: str, hits: list[RetrievedChunk]) -> GeneratedAnswer:
        if not hits:
            return GeneratedAnswer(
                text=ABSTAIN_TEXT,
                citations=(),
                evidence=(),
                model=self._model,
                abstained=True,
            )

        response = self._client.models.generate_content(
            model=self._model,
            contents=build_user_prompt(question, hits),
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_PROMPT,
                temperature=0.2,
                max_output_tokens=800,
            ),
        )
        prompt_tokens, completion_tokens, total_tokens = extract_token_usage(
            getattr(response, "usage_metadata", None)
        )
        try:
            text = (response.text or "").strip()
        except ValueError as exc:
            raise GenerationError("Gemini returned no usable text") from exc
        if not text:
            raise GenerationError("Gemini returned an empty response")

        return GeneratedAnswer(
            text=text,
            citations=select_citations(text, hits),
            evidence=tuple(hits),
            model=self._model,
            abstained=text.casefold() == ABSTAIN_TEXT.casefold(),
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=total_tokens,
        )
