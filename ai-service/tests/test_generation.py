"""Generation contract tests (Day 5)."""

from __future__ import annotations

import pytest

from app.core.config import settings
from app.generation import pipeline
from app.generation.generator import (
    ABSTAIN_TEXT,
    GeminiGenerator,
    GeneratedAnswer,
    GenerationError,
    select_citations,
)
from app.generation.prompt import build_user_prompt
from app.schemas import AccessScope, RetrievedChunk

SCOPE = AccessScope(tenant_id="t", user_id="u", allow_all=True)


def _hit(
    chunk_id: str,
    text: str,
    *,
    heading: tuple[str, ...] = (),
    page: int = 1,
    document_id: str = "doc-a",
    rank: int = 1,
) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        document_id=document_id,
        ordinal=0,
        text=text,
        token_count=1,
        page_start=page,
        page_end=page,
        heading_path=heading,
        block_ids=(f"{chunk_id}-b1",),
        score=1.0 - rank / 100,
        rank=rank,
    )


class _FakeResponse:
    def __init__(self, text: str | None) -> None:
        self.text = text


class _FakeModels:
    def __init__(self, response: _FakeResponse) -> None:
        self.response = response
        self.calls: list[dict[str, object]] = []

    def generate_content(self, **kwargs: object) -> _FakeResponse:
        self.calls.append(kwargs)
        return self.response


class _FakeClient:
    def __init__(self, response: _FakeResponse) -> None:
        self.models = _FakeModels(response)


def test_prompt_numbers_evidence_and_hides_page_metadata() -> None:
    hits = [
        _hit(
            "c1",
            "Remote work must follow policy.",
            heading=("3.Policy", "3.8 Remote Working"),
            page=5,
        ),
        _hit(
            "c2",
            "Report incidents immediately.",
            heading=("3.Policy", "3.10 Incidents"),
            page=6,
            rank=2,
        ),
    ]

    prompt = build_user_prompt("remote working rules", hits)

    assert "[1] section: 3.Policy > 3.8 Remote Working" in prompt
    assert "Remote work must follow policy." in prompt
    assert "[2] section: 3.Policy > 3.10 Incidents" in prompt
    assert "doc-a" not in prompt
    assert "p5" not in prompt


def test_select_citations_dedupes_and_ignores_invalid() -> None:
    hits = [_hit("c1", "one"), _hit("c2", "two", rank=2)]

    citations = select_citations("Alpha [1]. Beta [2][1]. Gamma [9].", hits)

    assert [citation.chunk_id for citation in citations] == ["c1", "c2"]
    assert citations[0].quote == "one"
    assert citations[1].page_start == 1


def test_generator_returns_text_and_mapped_citations() -> None:
    hits = [
        _hit(
            "c1",
            "Passwords must be strong.",
            heading=("3.Policy", "3.2 Passwords"),
            page=4,
        ),
        _hit("c2", "Other text.", rank=2),
    ]
    client = _FakeClient(_FakeResponse("Use strong passwords [1]."))

    result = GeminiGenerator(client=client).answer("password rules", hits)

    assert result.text == "Use strong passwords [1]."
    assert [citation.chunk_id for citation in result.citations] == ["c1"]
    assert result.evidence == tuple(hits)
    assert result.abstained is False
    assert result.model == settings.gemini_model

    call = client.models.calls[0]
    assert call["model"] == settings.gemini_model
    assert "Passwords must be strong." in call["contents"]
    assert call["config"].system_instruction


def test_generator_abstains_without_hits() -> None:
    client = _FakeClient(_FakeResponse("should not be used"))

    result = GeminiGenerator(client=client).answer("question", [])

    assert result.abstained is True
    assert result.text == ABSTAIN_TEXT
    assert result.citations == ()
    assert client.models.calls == []


def test_generator_rejects_empty_response() -> None:
    client = _FakeClient(_FakeResponse(""))

    with pytest.raises(GenerationError, match="empty"):
        GeminiGenerator(client=client).answer("question", [_hit("c1", "text")])


class _FakeIndex:
    def __init__(self, hits: list[RetrievedChunk]) -> None:
        self.hits = hits
        self.calls: list[tuple[str, AccessScope, int]] = []

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        self.calls.append((query, scope, top_k))
        return self.hits


class _FakeGenerator:
    def __init__(self) -> None:
        self.calls: list[tuple[str, list[RetrievedChunk]]] = []

    def answer(self, question: str, hits: list[RetrievedChunk]) -> GeneratedAnswer:
        self.calls.append((question, hits))
        return GeneratedAnswer(
            text="ok [1]",
            citations=(),
            evidence=tuple(hits),
            model="fake",
            abstained=False,
        )


def test_answer_question_retrieves_then_generates() -> None:
    hits = [_hit("c1", "evidence")]
    index = _FakeIndex(hits)
    fake = _FakeGenerator()

    result = pipeline.answer_question(index, "  question  ", SCOPE, generator=fake)

    assert index.calls == [("question", SCOPE, 4)]
    assert fake.calls == [("question", hits)]
    assert result.text == "ok [1]"


def test_answer_question_abstains_without_hits() -> None:
    result = pipeline.answer_question(_FakeIndex([]), "question", SCOPE)

    assert result.abstained is True
    assert result.text == ABSTAIN_TEXT
    assert result.evidence == ()


def test_answer_question_rejects_blank() -> None:
    with pytest.raises(ValueError, match="question"):
        pipeline.answer_question(_FakeIndex([]), "   ", SCOPE)
