from __future__ import annotations

import numpy as np
import pytest

from app.core.config import settings
from app.embeddings import embedder


class _FakeModel:
    def __init__(self) -> None:
        self.calls: list[list[str]] = []

    def encode(self, texts: list[str], **_: object) -> np.ndarray:
        self.calls.append(list(texts))
        rows = []
        for text in texts:
            raw = np.array([1.0, float(len(text) + 1), 2.0], dtype=np.float32)
            rows.append(raw / np.linalg.norm(raw))
        return np.vstack(rows)


def test_query_uses_prefix_documents_do_not(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = _FakeModel()
    monkeypatch.setattr(embedder, "_model", lambda: fake)

    embedder.embed_documents(["alpha", "beta"])
    embedder.embed_query("  alpha  ")

    assert fake.calls == [
        ["alpha", "beta"],
        [settings.query_prefix + "alpha"],
    ]


def test_empty_documents_short_circuit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(embedder, "_model", lambda: pytest.fail("model must not load"))

    vectors = embedder.embed_documents([])

    assert vectors.shape == (0, settings.embedding_dim)
    assert vectors.dtype == np.float32


def test_blank_inputs_rejected() -> None:
    with pytest.raises(ValueError, match="query"):
        embedder.embed_query("   ")
    with pytest.raises(ValueError, match="document texts"):
        embedder.embed_documents(["ok", "   "])


def test_real_model_shape_and_normalization() -> None:
    query = embedder.embed_query("password rules")
    documents = embedder.embed_documents(["password rules", "remote working"])

    assert query.shape == (settings.embedding_dim,)
    assert documents.shape == (2, settings.embedding_dim)
    assert query.dtype == np.float32
    assert documents.dtype == np.float32
    assert np.isclose(np.linalg.norm(query), 1.0, atol=1e-5)
    assert np.allclose(np.linalg.norm(documents, axis=1), 1.0, atol=1e-5)
