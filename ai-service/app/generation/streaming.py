"""Streaming answer generation for SSE (Day 13).

The streaming path shares the same prompt and abstention contract as the
non-streaming generator. It yields text deltas only; citations are attached by
the API layer after the full text is known.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Protocol

from google import genai
from google.genai import types

from app.core.config import settings
from app.generation.generator import (
    ABSTAIN_TEXT,
    GenerationError,
    extract_token_usage,
)
from app.generation.prompt import SYSTEM_PROMPT, build_user_prompt
from app.schemas import RetrievedChunk

__all__ = ["GeminiStreamingGenerator", "StreamingAnswerGenerator"]

TokenUsageTuple = tuple[int, int, int]


class StreamingAnswerGenerator(Protocol):
    def stream_answer(
        self,
        question: str,
        hits: list[RetrievedChunk],
    ) -> Iterator[str]: ...


class GeminiStreamingGenerator:
    """Yield Gemini text deltas without changing the citation contract."""

    def __init__(self, client: genai.Client | None = None) -> None:
        if client is None:
            if settings.gemini_api_key is None:
                raise GenerationError("GEMINI_API_KEY is not set")
            client = genai.Client(api_key=settings.gemini_api_key.get_secret_value())
        self._client = client
        self._model = settings.gemini_model

    def stream_answer_with_usage(
        self,
        question: str,
        hits: list[RetrievedChunk],
    ) -> Iterator[tuple[str, TokenUsageTuple | None]]:
        """Yield ``(text_delta, usage)`` so the API can report real token usage.

        Gemini may only attach usage metadata to the final chunk (sometimes a
        chunk without text), therefore an empty-text usage marker is yielded at
        the end when metadata exists.
        """

        if not hits:
            yield ABSTAIN_TEXT, (0, 0, 0)
            return

        response = self._client.models.generate_content_stream(
            model=self._model,
            contents=build_user_prompt(question, hits),
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_PROMPT,
                temperature=0.2,
                max_output_tokens=800,
            ),
        )

        emitted = False
        last_usage: TokenUsageTuple | None = None
        for chunk in response:
            usage = extract_token_usage(getattr(chunk, "usage_metadata", None))
            if any(usage):
                last_usage = usage
            try:
                text = chunk.text
            except ValueError:
                continue
            if text:
                emitted = True
                yield text, last_usage

        if not emitted:
            raise GenerationError("Gemini returned no usable text")
        if last_usage is not None:
            yield "", last_usage

    def stream_answer(
        self,
        question: str,
        hits: list[RetrievedChunk],
    ) -> Iterator[str]:
        for delta, _usage in self.stream_answer_with_usage(question, hits):
            if delta:
                yield delta
