"""Keyword and hybrid retrieval contract tests (Day 9a)."""

from __future__ import annotations

from app.retrieval.hybrid import HybridIndex, reciprocal_rank_fusion
from app.retrieval.keyword_index import KeywordIndex
from app.schemas import AccessScope, Chunk, RetrievedChunk

ALL = AccessScope(tenant_id="t", user_id="u", allow_all=True)


def _chunk(
    chunk_id: str,
    text: str,
    *,
    document_id: str = "doc-a",
    ordinal: int = 0,
) -> Chunk:
    return Chunk(
        chunk_id=chunk_id,
        document_id=document_id,
        ordinal=ordinal,
        text=text,
        token_count=len(text.split()),
        page_start=1,
        page_end=1,
        heading_path=(),
        block_ids=(f"{chunk_id}-b",),
    )


def _hit(chunk_id: str, rank: int, *, document_id: str = "doc-a") -> RetrievedChunk:
    return RetrievedChunk(
        **_chunk(chunk_id, f"text {chunk_id}", document_id=document_id).model_dump(),
        score=1.0 / rank,
        rank=rank,
    )


def test_keyword_ranks_shorter_exact_match_first() -> None:
    index = KeywordIndex(
        [
            _chunk("c1", "banana", ordinal=0),
            _chunk("c2", "banana apple", ordinal=1),
            _chunk("c3", "banana apple pear", ordinal=2),
        ]
    )

    hits = index.search("banana", ALL, top_k=3)

    assert [hit.chunk_id for hit in hits] == ["c1", "c2", "c3"]
    assert [hit.rank for hit in hits] == [1, 2, 3]


def test_keyword_applies_scope_and_deny_all() -> None:
    index = KeywordIndex(
        [
            _chunk("a1", "alpha", document_id="doc-a"),
            _chunk("b1", "alpha", document_id="doc-b"),
        ]
    )
    scoped = AccessScope(tenant_id="t", user_id="u", document_ids=frozenset({"doc-b"}))

    assert [hit.chunk_id for hit in index.search("alpha", scoped, top_k=5)] == ["b1"]
    assert index.search("alpha", AccessScope(tenant_id="t", user_id="u"), top_k=5) == []


def test_keyword_returns_nothing_for_unknown_terms() -> None:
    index = KeywordIndex([_chunk("c1", "alpha beta")])

    assert index.search("gamma", ALL, top_k=5) == []


def test_keyword_ties_are_deterministic() -> None:
    index = KeywordIndex([_chunk("c2", "alpha"), _chunk("c1", "alpha")])

    hits = index.search("alpha", ALL, top_k=5)

    assert [hit.chunk_id for hit in hits] == ["c1", "c2"]


def test_keyword_validates_inputs() -> None:
    index = KeywordIndex([_chunk("c1", "alpha")])

    try:
        index.search(" ", ALL, top_k=5)
    except ValueError as exc:
        assert "blank" in str(exc)
    else:
        raise AssertionError("blank query should fail")

    try:
        index.search("alpha", ALL, top_k=0)
    except ValueError as exc:
        assert "top_k" in str(exc)
    else:
        raise AssertionError("non-positive top_k should fail")


def test_rrf_fuses_ranks_and_deduplicates() -> None:
    fused = reciprocal_rank_fusion(
        [
            [_hit("a", 1), _hit("b", 2)],
            [_hit("b", 1), _hit("c", 2)],
        ],
        rrf_k=60,
        top_k=5,
    )

    assert [hit.chunk_id for hit in fused] == ["b", "a", "c"]
    assert [hit.rank for hit in fused] == [1, 2, 3]
    assert fused[0].score == 1 / 61 + 1 / 62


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


def test_hybrid_uses_configured_candidate_depths() -> None:
    dense = _FakeIndex([_hit("a", 1), _hit("b", 2)])
    keyword = _FakeIndex([_hit("b", 1), _hit("c", 2)])
    hybrid = HybridIndex(dense, keyword, dense_k=30, keyword_k=25, candidate_k=40)

    hits = hybrid.search("question", ALL, top_k=5)

    assert [hit.chunk_id for hit in hits] == ["b", "a", "c"]
    assert dense.calls == [("question", ALL, 30)]
    assert keyword.calls == [("question", ALL, 25)]


def test_hybrid_caps_candidates_and_honours_deny_all() -> None:
    dense = _FakeIndex([_hit("a", 1), _hit("b", 2)])
    keyword = _FakeIndex([_hit("b", 1)])
    hybrid = HybridIndex(dense, keyword, candidate_k=40)

    assert len(hybrid.search("question", ALL, top_k=100)) == 2
    assert dense.calls[-1][2] == 30

    dense.calls.clear()
    keyword.calls.clear()
    assert hybrid.search("question", AccessScope(tenant_id="t", user_id="u")) == []
    assert dense.calls == []
    assert keyword.calls == []


def test_hybrid_validates_arguments() -> None:
    dense = _FakeIndex([])
    keyword = _FakeIndex([])

    try:
        HybridIndex(dense, keyword, candidate_k=0)
    except ValueError as exc:
        assert "candidate_k" in str(exc)
    else:
        raise AssertionError("candidate_k=0 should fail")

    try:
        hybrid = HybridIndex(dense, keyword)
        hybrid.search("question", ALL, top_k=0)
    except ValueError as exc:
        assert "top_k" in str(exc)
    else:
        raise AssertionError("top_k=0 should fail")
