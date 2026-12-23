"""Run one retrieval configuration over a gold set.

Evaluation is retrieval-only: no Gemini calls, no prompt construction. The
scope is ``allow_all`` because the gold set spans the whole corpus; the gold
document id is used for relevance, not to pre-filter the search.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import Protocol

from app.evaluation.dataset import GoldQuestion
from app.evaluation.metrics import (
    AggregateMetrics,
    QuestionScore,
    aggregate,
    normalise_k_values,
    score_question,
)
from app.schemas import AccessScope, RetrievedChunk

__all__ = ["EvalReport", "SearchIndex", "evaluate", "misses"]


class SearchIndex(Protocol):
    """The minimal index contract evaluation needs."""

    @property
    def size(self) -> int: ...

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]: ...


@dataclass(frozen=True)
class EvalReport:
    """One full run: per-question scores plus overall and per-document means."""

    index_size: int
    k_values: tuple[int, ...]
    scores: tuple[QuestionScore, ...]
    overall: AggregateMetrics
    by_document: dict[str, AggregateMetrics]


def evaluate(
    index: SearchIndex,
    questions: Sequence[GoldQuestion],
    *,
    k_values: Iterable[int] = (1, 3, 5),
    tenant_id: str = "eval",
) -> EvalReport:
    """Retrieve once at max(k) per question, then score every cutoff."""
    ks = normalise_k_values(k_values)
    if not questions:
        raise ValueError("at least one gold question is required")

    ids = [question.id for question in questions]
    if len(ids) != len(set(ids)):
        raise ValueError("gold question ids must be unique")

    scope = AccessScope(tenant_id=tenant_id, user_id="eval", allow_all=True)
    top_k = max(ks)
    scores: list[QuestionScore] = []

    for question in questions:
        hits = index.search(question.question, scope, top_k=top_k)
        scores.append(score_question(question, hits, ks))

    by_document: dict[str, list[QuestionScore]] = {}
    for score in scores:
        by_document.setdefault(score.question.document_id, []).append(score)

    return EvalReport(
        index_size=index.size,
        k_values=ks,
        scores=tuple(scores),
        overall=aggregate(scores, ks),
        by_document={
            document_id: aggregate(document_scores, ks)
            for document_id, document_scores in by_document.items()
        },
    )


def misses(report: EvalReport, k: int) -> tuple[QuestionScore, ...]:
    """Questions that did not cover every gold page within the top k."""
    if k not in report.k_values:
        raise ValueError(f"k={k} was not part of this report")
    return tuple(score for score in report.scores if score.recall_at_k[k] < 1.0)
