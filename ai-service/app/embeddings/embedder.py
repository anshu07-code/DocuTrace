"""Turn text into normalized BGE vectors.

The BGE retrieval instruction is applied to queries only. Documents are
embedded as-is. Every vector is L2-normalized, so cosine similarity is just a
dot product.
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np
from sentence_transformers import SentenceTransformer

from app.core.config import settings

__all__ = ["embed_documents", "embed_query"]

_BATCH_SIZE = 32


@lru_cache(maxsize=1)
def _model() -> SentenceTransformer:
    """Return a cached embedding model. Load the model once per process."""
    model = SentenceTransformer(settings.embedding_model, device="cpu")
    actual = model.get_embedding_dimension()
    if actual != settings.embedding_dim:
        raise ValueError(
            f"embedding model {settings.embedding_model} has dim {actual}, "
            f"but config expects {settings.embedding_dim}"
        )
    return model


def embed_documents(texts: list[str]) -> np.ndarray:
    """Embed chunk texts. Shape: (len(texts), EMBEDDING_DIM), float32."""
    if not texts:
        return np.zeros((0, settings.embedding_dim), dtype=np.float32)
    if any(not text.strip() for text in texts):
        raise ValueError("document texts must not be blank")

    vectors = _model().encode(
        texts,
        batch_size=_BATCH_SIZE,
        normalize_embeddings=True,
        convert_to_numpy=True,
        show_progress_bar=False,
    )
    return np.asarray(vectors, dtype=np.float32)


def embed_query(query: str) -> np.ndarray:
    """Embed a query string with the BGE prefix. Shape: (EMBEDDING_DIM,)."""
    cleaned = query.strip()
    if not cleaned:
        raise ValueError("query must not be blank")

    vector = _model().encode(
        [settings.query_prefix + cleaned],
        batch_size=1,
        normalize_embeddings=True,
        convert_to_numpy=True,
        show_progress_bar=False,
    )[0]

    return np.asarray(vector, dtype=np.float32)
