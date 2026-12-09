from __future__ import annotations

from pathlib import Path

import numpy as np
import pytest

from app.chunking.chunker import chunk_document
from app.core.config import settings
from app.parsers import parse_document
from app.retrieval import local_index
from app.retrieval.local_index import LocalIndex
from app.schemas import AccessScope, Chunk

RAW = Path(__file__).resolve().parents[1] / "data" / "raw"


def _chunk(chunk_id: str, document_id: str, text: str, ordinal: int = 0) -> Chunk:
    return Chunk(
        chunk_id=chunk_id,
        document_id=document_id,
        ordinal=ordinal,
        text=text,
        token_count=1,
        page_start=1,
        page_end=1,
        block_ids=(f"{chunk_id}-b1",),
    )


def _unit(position: int) -> np.ndarray:
    vector = np.zeros(settings.embedding_dim, dtype=np.float32)
    vector[position] = 1.0
    return vector


def _index() -> LocalIndex:
    chunks = [
        _chunk("c1", "doc-a", "alpha", ordinal=0),
        _chunk("c2", "doc-a", "beta", ordinal=1),
        _chunk("c3", "doc-b", "gamma", ordinal=0),
    ]
    vectors = np.stack([_unit(0), _unit(1), _unit(2)])
    return LocalIndex(
        chunks=chunks,
        vectors=vectors,
        embedding_model=settings.embedding_model,
        embedding_dim=settings.embedding_dim,
    )


def _query_vector() -> np.ndarray:
    vector = np.zeros(settings.embedding_dim, dtype=np.float32)
    vector[0] = 0.8
    vector[1] = 0.6
    return vector


def test_search_ranks_by_cosine(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(local_index, "embed_query", lambda _: _query_vector())

    hits = _index().search(
        "anything",
        AccessScope(tenant_id="t", user_id="u", allow_all=True),
        top_k=2,
    )

    assert [hit.chunk_id for hit in hits] == ["c1", "c2"]
    assert [hit.rank for hit in hits] == [1, 2]
    assert hits[0].score == pytest.approx(0.8)
    assert hits[1].score == pytest.approx(0.6)


def test_scope_is_enforced_before_ranking(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(local_index, "embed_query", lambda _: _query_vector())

    scope = AccessScope(
        tenant_id="t",
        user_id="u",
        document_ids=frozenset({"doc-b"}),
    )
    hits = _index().search("anything", scope, top_k=5)

    assert [hit.chunk_id for hit in hits] == ["c3"]
    assert hits[0].score == pytest.approx(0.0)


def test_deny_all_short_circuits(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(local_index, "embed_query", lambda _: pytest.fail("must not embed"))

    hits = _index().search(
        "anything",
        AccessScope(tenant_id="t", user_id="u"),
    )

    assert hits == []


def test_build_embeds_chunk_texts(monkeypatch: pytest.MonkeyPatch) -> None:
    chunks = [_chunk("c1", "doc-a", "alpha"), _chunk("c2", "doc-a", "beta")]
    expected = np.stack([_unit(0), _unit(1)])
    captured: list[list[str]] = []

    def fake_embed(texts: list[str]) -> np.ndarray:
        captured.append(texts)
        return expected

    monkeypatch.setattr(local_index, "embed_documents", fake_embed)
    index = LocalIndex.build(chunks)

    assert captured == [["alpha", "beta"]]
    assert np.array_equal(index.vectors, expected)
    assert index.embedding_model == settings.embedding_model


def test_empty_build_rejected() -> None:
    with pytest.raises(ValueError, match="zero chunks"):
        LocalIndex.build([])


def test_save_and_load_round_trip(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    index = _index()
    path = tmp_path / "index.npz"
    index.save(path)
    loaded = LocalIndex.load(path)

    assert [chunk.model_dump() for chunk in loaded.chunks] == [
        chunk.model_dump() for chunk in index.chunks
    ]
    assert np.array_equal(loaded.vectors, index.vectors)

    monkeypatch.setattr(local_index, "embed_query", lambda _: _query_vector())
    hits = loaded.search(
        "anything",
        AccessScope(tenant_id="t", user_id="u", allow_all=True),
        top_k=2,
    )
    assert [hit.chunk_id for hit in hits] == ["c1", "c2"]


def test_duplicate_chunk_ids_rejected() -> None:
    chunks = [_chunk("c1", "doc-a", "alpha"), _chunk("c1", "doc-a", "beta")]
    vectors = np.stack([_unit(0), _unit(1)])

    with pytest.raises(ValueError, match="unique"):
        LocalIndex(
            chunks=chunks,
            vectors=vectors,
            embedding_model=settings.embedding_model,
            embedding_dim=settings.embedding_dim,
        )


def test_unnormalized_vectors_rejected() -> None:
    chunks = [_chunk("c1", "doc-a", "alpha"), _chunk("c2", "doc-a", "beta")]
    vectors = np.stack([_unit(0) * 2.0, _unit(1)])

    with pytest.raises(ValueError, match="normalized"):
        LocalIndex(
            chunks=chunks,
            vectors=vectors,
            embedding_model=settings.embedding_model,
            embedding_dim=settings.embedding_dim,
        )


def test_real_pdf_end_to_end() -> None:
    document = parse_document(RAW / "it_acceptable_use_strathclyde.pdf")
    chunks = chunk_document(document, mode="structure")
    index = LocalIndex.build(chunks)

    hits = index.search(
        "remote working requirements",
        AccessScope(tenant_id="local", user_id="local", allow_all=True),
        top_k=3,
    )

    assert hits
    assert hits[0].heading_path[-1] == "3.8 Remote Working"
    assert hits[0].page_start == 5
