from __future__ import annotations

import pytest

from app.generation.generator import ABSTAIN_TEXT, GeneratedAnswer
from app.graphs.rag import answer_question_graph, build_rag_graph
from app.schemas import AccessScope, Citation, RetrievedChunk

SCOPE = AccessScope(tenant_id="org", user_id="user", allow_all=True)


def _hit() -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id="c1",
        document_id="d1",
        ordinal=0,
        text="Remote work is allowed with manager approval.",
        token_count=7,
        page_start=4,
        page_end=4,
        heading_path=("Remote work",),
        block_ids=("b1",),
        score=0.9,
        rank=1,
    )


def _unused_answer() -> GeneratedAnswer:
    return GeneratedAnswer(
        text="unused",
        citations=(),
        evidence=(),
        model="fake",
        abstained=False,
    )


class FakeIndex:
    def __init__(self, hits):
        self.hits = hits
        self.calls = []

    def search(self, query, scope, *, top_k=5):
        self.calls.append((query, scope, top_k))
        return self.hits[:top_k]


class FakeGenerator:
    def __init__(self, answer):
        self.answer_value = answer
        self.calls = []

    def answer(self, question, hits):
        self.calls.append((question, hits))
        return self.answer_value


def test_no_hits_abstains_without_calling_generator():
    generator = FakeGenerator(
        GeneratedAnswer(
            text="should not be used",
            citations=(),
            evidence=(),
            model="fake",
            abstained=False,
        )
    )
    graph = build_rag_graph(FakeIndex([]), generator)

    result = graph.invoke({"question": "q", "scope": SCOPE})

    assert result["answer"].abstained is True
    assert result["answer"].text == ABSTAIN_TEXT
    assert generator.calls == []


def test_scope_and_top_k_are_passed_to_retrieval():
    index = FakeIndex([])
    graph = build_rag_graph(
        index,
        FakeGenerator(
            GeneratedAnswer(
                text="unused",
                citations=(),
                evidence=(),
                model="fake",
                abstained=False,
            )
        ),
    )

    graph.invoke({"question": "remote work?", "scope": SCOPE, "top_k": 3})

    assert index.calls[0][0] == "remote work?"
    assert index.calls[0][1] is SCOPE
    assert index.calls[0][2] == 3


def test_hits_are_passed_to_generator_and_citations_returned():
    hit = _hit()
    citation = Citation(
        document_id=hit.document_id,
        chunk_id=hit.chunk_id,
        page_start=hit.page_start,
        page_end=hit.page_end,
        quote=hit.text,
        heading_path=hit.heading_path,
    )
    expected = GeneratedAnswer(
        text="Remote work is allowed [1].",
        citations=(citation,),
        evidence=(hit,),
        model="fake",
        abstained=False,
    )
    generator = FakeGenerator(expected)
    graph = build_rag_graph(FakeIndex([hit]), generator)

    result = graph.invoke({"question": "remote work?", "scope": SCOPE})

    assert generator.calls[0][0] == "remote work?"
    assert generator.calls[0][1] == [hit]
    assert result["answer"] is expected
    assert result["answer"].citations == (citation,)


def test_blank_question_is_rejected():
    with pytest.raises(ValueError, match="blank"):
        answer_question_graph(
            FakeIndex([]),
            "   ",
            SCOPE,
            generator=FakeGenerator(_unused_answer()),
        )
