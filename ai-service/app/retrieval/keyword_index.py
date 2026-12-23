"""In-memory BM25 keyword retrieval over the same chunks as the dense index.

This is the local stand-in for Postgres full-text search (Day 11). It exists so
keyword and hybrid rows can be measured before the database is introduced. The
access-scope contract is identical to dense retrieval: unauthorized chunks are
never scored or returned.

BM25 is deliberately simple here: lowercase alphanumeric tokens, Robertson/Sparck
Jones IDF, and the standard ``k1``/``b`` parameters. No stemming, synonyms, or
query rewriting. That keeps the first keyword baseline honest and reproducible.
"""

from __future__ import annotations

import math
import re
from collections import Counter
from collections.abc import Sequence

from app.schemas import AccessScope, Chunk, RetrievedChunk

__all__ = ["KeywordIndex", "tokenize"]

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def tokenize(text: str) -> list[str]:
    """Lowercase and split on non-alphanumeric characters."""
    return _TOKEN_RE.findall(text.casefold())


class KeywordIndex:
    """Exact BM25 scoring over a fixed chunk collection."""

    def __init__(
        self,
        chunks: Sequence[Chunk],
        *,
        k1: float = 1.5,
        b: float = 0.75,
    ) -> None:
        if k1 <= 0:
            raise ValueError("k1 must be positive")
        if not 0 <= b <= 1:
            raise ValueError("b must be between 0 and 1")

        self.chunks = list(chunks)
        self.k1 = k1
        self.b = b

        if len({chunk.chunk_id for chunk in self.chunks}) != len(self.chunks):
            raise ValueError("chunk_id values must be unique in a keyword index")

        self._term_frequencies = tuple(Counter(tokenize(chunk.text)) for chunk in self.chunks)
        self._document_lengths = tuple(
            sum(frequencies.values()) for frequencies in self._term_frequencies
        )
        self._document_frequency: Counter[str] = Counter()
        for frequencies in self._term_frequencies:
            self._document_frequency.update(frequencies.keys())

        total_length = sum(self._document_lengths)
        self._average_length = total_length / len(self.chunks) if self.chunks else 0.0

    @property
    def size(self) -> int:
        return len(self.chunks)

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        """Return the highest-BM25 chunks the scope allows."""
        if top_k <= 0:
            raise ValueError("top_k must be positive")
        if not query.strip():
            raise ValueError("query must not be blank")
        if scope.is_deny_all or not self.chunks or self._average_length == 0:
            return []

        terms = tuple(dict.fromkeys(tokenize(query)))
        if not terms:
            return []

        allowed = [
            index for index, chunk in enumerate(self.chunks) if scope.allows(chunk.document_id)
        ]
        if not allowed:
            return []

        corpus_size = len(self.chunks)
        scored: list[tuple[float, int]] = []
        for index in allowed:
            frequencies = self._term_frequencies[index]
            document_length = self._document_lengths[index]
            length_normalisation = self.k1 * (
                1 - self.b + self.b * document_length / self._average_length
            )

            score = 0.0
            for term in terms:
                frequency = frequencies.get(term, 0)
                if frequency == 0:
                    continue
                document_frequency = self._document_frequency[term]
                idf = math.log(
                    1 + (corpus_size - document_frequency + 0.5) / (document_frequency + 0.5)
                )
                score += idf * (frequency * (self.k1 + 1)) / (frequency + length_normalisation)

            if score > 0:
                scored.append((score, index))

        scored.sort(key=lambda item: (-item[0], self.chunks[item[1]].chunk_id))
        return [
            RetrievedChunk(
                **self.chunks[index].model_dump(),
                score=float(score),
                rank=rank,
            )
            for rank, (score, index) in enumerate(scored[:top_k], start=1)
        ]
