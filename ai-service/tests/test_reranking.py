"""Reranking contract tests (Day 7)."""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np
import pytest

from app.core.config import settings
from app.reranking import (
    CrossEncoderReranker,
    RerankedIndex,
    RerankError,
    rerank_hits,
)
from app.schemas import AccessScope, RetrievedChunk

SCOPE = AccessScope(tenant_id="t", user_id="u", allow_all=True)


def _hit(
    chunk_id: str,
    rank: int,
    *,
    text: str = "text",
    score: float = 0.0,
) -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id=chunk_id,
        document_id="doc-a",
        ordinal=rank - 1,
        text=text,
        token_count=1,
        page_start=1,
        page_end=1,
        heading_path=(),
        block_ids=(f"{chunk_id}-b",),
        score=score,
        rank=rank,
    )


class _FakeIndex:
    def __init__(self, hits: list[RetrievedChunk]) -> None:
        self.hits = hits
        self.chunks = ["chunk"]
        self.calls: list[tuple[str, AccessScope, int]] = []

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        self.calls.append((query, scope, top_k))
        return self.hits[:top_k]


class _FakeReranker:
    def __init__(self, scores: list[float]) -> None:
        self.scores = scores
        self.calls: list[tuple[str, list[str]]] = []

    def score(self, query: str, texts: Sequence[str]) -> list[float]:
        self.calls.append((query, list(texts)))
        return self.scores


class _FakeModel:
    def __init__(self, scores: list[float]) -> None:
        self.scores = scores
        self.calls: list[tuple[list[tuple[str, str]], int, bool]] = []

    def predict(
        self,
        inputs: Sequence[tuple[str, str]],
        *,
        batch_size: int,
        show_progress_bar: bool,
    ) -> object:
        self.calls.append((list(inputs), batch_size, show_progress_bar))
        return np.asarray(self.scores, dtype=np.float32)


def test_rerank_reorders_and_renumbers() -> None:
    hits = [
        _hit("a", 1, text="alpha", score=0.9),
        _hit("b", 2, text="beta", score=0.8),
        _hit("c", 3, text="gamma", score=0.7),
    ]
    reranker = _FakeReranker([-2.0, 5.0, 1.0])

    result = rerank_hits("q", hits, reranker, top_k=2)

    assert [hit.chunk_id for hit in result] == ["b", "c"]
    assert [hit.rank for hit in result] == [1, 2]
    assert [hit.score for hit in result] == [5.0, 1.0]
    assert reranker.calls == [("q", ["alpha", "beta", "gamma"])]


def test_rerank_ties_keep_dense_order() -> None:
    hits = [_hit("a", 1), _hit("b", 2), _hit("c", 3)]

    result = rerank_hits("q", hits, _FakeReranker([1.0, 1.0, 0.0]), top_k=2)

    assert [hit.chunk_id for hit in result] == ["a", "b"]


def test_rerank_empty_candidates_short_circuits() -> None:
    reranker = _FakeReranker([])

    assert rerank_hits("q", [], reranker, top_k=5) == []
    assert reranker.calls == []


def test_rerank_rejects_bad_inputs() -> None:
    with pytest.raises(ValueError, match="top_k"):
        rerank_hits("q", [_hit("a", 1)], _FakeReranker([1.0]), top_k=0)
    with pytest.raises(ValueError, match="query"):
        rerank_hits("   ", [_hit("a", 1)], _FakeReranker([1.0]), top_k=1)


def test_rerank_rejects_score_mismatch() -> None:
    with pytest.raises(RerankError, match="scores"):
        rerank_hits("q", [_hit("a", 1)], _FakeReranker([1.0, 2.0]), top_k=1)


def test_wrapper_uses_candidate_depth_and_top_k() -> None:
    hits = [_hit(str(index), index) for index in range(1, 6)]
    index = _FakeIndex(hits)
    reranker = _FakeReranker([5.0, 4.0, 3.0])

    wrapped = RerankedIndex(index, reranker, candidate_k=3)
    result = wrapped.search("q", SCOPE, top_k=2)

    assert index.calls == [("q", SCOPE, 3)]
    assert reranker.calls[0][1] == ["text", "text", "text"]
    assert len(result) == 2
    assert [hit.rank for hit in result] == [1, 2]


def test_wrapper_uses_top_k_when_larger_than_depth() -> None:
    hits = [_hit(str(index), index) for index in range(1, 6)]
    index = _FakeIndex(hits)
    wrapped = RerankedIndex(index, _FakeReranker([1.0] * 5), candidate_k=2)

    result = wrapped.search("q", SCOPE, top_k=5)

    assert index.calls[0][2] == 5
    assert len(result) == 5


def test_wrapper_passes_scope_and_exposes_chunks() -> None:
    index = _FakeIndex([_hit("a", 1)])
    wrapped = RerankedIndex(index, _FakeReranker([1.0]), candidate_k=5)

    wrapped.search("q", SCOPE, top_k=1)

    assert index.calls[0][1] is SCOPE
    assert wrapped.chunks is index.chunks


def test_wrapper_rejects_nonpositive_depths() -> None:
    with pytest.raises(ValueError, match="candidate_k"):
        RerankedIndex(_FakeIndex([]), _FakeReranker([]), candidate_k=0)

    wrapped = RerankedIndex(_FakeIndex([_hit("a", 1)]), _FakeReranker([1.0]))
    with pytest.raises(ValueError, match="top_k"):
        wrapped.search("q", SCOPE, top_k=0)


def test_wrapper_empty_candidates_do_not_call_reranker() -> None:
    reranker = _FakeReranker([1.0])
    wrapped = RerankedIndex(_FakeIndex([]), reranker, candidate_k=5)

    assert wrapped.search("q", SCOPE, top_k=5) == []
    assert reranker.calls == []


def test_cross_encoder_reranker_scores_pairs() -> None:
    model = _FakeModel([0.5, -0.5])
    reranker = CrossEncoderReranker(model=model)

    scores = reranker.score(" q ", ["a", "b"])

    assert scores == pytest.approx([0.5, -0.5])
    pairs, batch_size, progress = model.calls[0]
    assert pairs == [("q", "a"), ("q", "b")]
    assert batch_size == settings.rerank_batch_size
    assert progress is False


def test_cross_encoder_reranker_empty_texts() -> None:
    model = _FakeModel([])
    reranker = CrossEncoderReranker(model=model)

    assert reranker.score("q", []) == []
    assert model.calls == []


def test_cross_encoder_reranker_rejects_mismatch() -> None:
    reranker = CrossEncoderReranker(model=_FakeModel([1.0]))

    with pytest.raises(RerankError, match="scores"):
        reranker.score("q", ["a", "b"])


def test_cross_encoder_reranker_rejects_nan() -> None:
    reranker = CrossEncoderReranker(model=_FakeModel([float("nan")]))

    with pytest.raises(RerankError, match="non-finite"):
        reranker.score("q", ["a"])


def test_cross_encoder_reranker_rejects_blank_query() -> None:
    reranker = CrossEncoderReranker(model=_FakeModel([1.0]))

    with pytest.raises(ValueError, match="query"):
        reranker.score("   ", ["a"])
