"""Page-level retrieval metrics used by the Day 6 baseline.

Definitions (binary relevance, one relevance judgement per gold page):

- Recall@k: fraction of gold pages covered by at least one hit in the top k.
- MRR: 1 / rank of the first relevant hit, averaged over questions.
- nDCG@k: DCG / IDCG with gain 1 for each gold page first covered in the top k.

Ranks are 1-based. A hit is judged relevant only when the document matches,
the page range overlaps a gold page, and (when both sides provide headings)
the gold section appears in the chunk's ``heading_path``.
"""

from __future__ import annotations

import math
from collections.abc import Iterable, Sequence
from dataclasses import dataclass

from app.evaluation.dataset import GoldQuestion
from app.schemas import RetrievedChunk

__all__ = [
    "AggregateMetrics",
    "QuestionScore",
    "aggregate",
    "is_relevant",
    "ndcg_at_k",
    "normalise_k_values",
    "recall_at_k",
    "reciprocal_rank",
    "relevant_ranks",
    "score_question",
]


def normalise_k_values(k_values: Iterable[int]) -> tuple[int, ...]:
    """Return sorted, unique, positive cutoffs."""
    values = tuple(sorted(set(k_values)))
    if not values:
        raise ValueError("at least one k value is required")
    if any(value <= 0 for value in values):
        raise ValueError("k values must be positive")
    return values


def is_relevant(hit: RetrievedChunk, question: GoldQuestion) -> bool:
    """Judge one hit against one gold location.

    The section check is skipped when the gold record has no section, or when
    the chunk has no heading path (fixed/recursive chunking). In those cases a
    correct document and page is the best available signal.
    """
    if hit.document_id != question.document_id:
        return False

    hit_pages = set(range(hit.page_start, hit.page_end + 1))
    if not hit_pages.intersection(question.pages):
        return False

    if question.section is None or not hit.heading_path:
        return True
    return question.section in hit.heading_path


def relevant_ranks(hits: Sequence[RetrievedChunk], question: GoldQuestion) -> tuple[int, ...]:
    """Return one rank per gold page: the first hit that covers that page.

    A single chunk can span several gold pages. It credits every still-uncovered
    page it covers at the same rank, so page-level recall and nDCG do not depend
    on whether one chunk or several chunks happened to cover the answer.
    """
    remaining = set(question.pages)
    ranks: list[int] = []

    for position, hit in enumerate(hits, start=1):
        if not is_relevant(hit, question):
            continue
        covered = remaining.intersection(range(hit.page_start, hit.page_end + 1))
        if covered:
            ranks.extend([position] * len(covered))
            remaining -= covered

    return tuple(ranks)


def recall_at_k(ranks: Sequence[int], num_relevant: int, k: int) -> float:
    """Fraction of gold pages found in the top k."""
    if k <= 0:
        raise ValueError("k must be positive")
    if num_relevant <= 0:
        raise ValueError("num_relevant must be positive")
    found = sum(1 for rank in ranks if rank <= k)
    return found / num_relevant


def reciprocal_rank(ranks: Sequence[int]) -> float:
    """1 / rank of the first relevant hit, or 0 when nothing was found."""
    return 1.0 / ranks[0] if ranks else 0.0


def ndcg_at_k(ranks: Sequence[int], num_relevant: int, k: int) -> float:
    """Binary-gain nDCG@k over page-level relevance.

    ``ranks`` holds one rank per found gold page. Pages first covered by the
    same hit share a rank; that hit contributes a gain equal to the number of
    new pages it covers. Missing pages are added to the ideal ranking as gain-1
    items, which keeps nDCG in ``[0, 1]`` even when one chunk spans several
    gold pages.
    """
    if k <= 0:
        raise ValueError("k must be positive")
    if num_relevant <= 0:
        raise ValueError("num_relevant must be positive")

    gains_by_rank: dict[int, int] = {}
    for rank in ranks:
        gains_by_rank[rank] = gains_by_rank.get(rank, 0) + 1

    dcg = math.fsum(gain / math.log2(rank + 1) for rank, gain in gains_by_rank.items() if rank <= k)

    gains = list(gains_by_rank.values())
    gains.extend([1] * (num_relevant - len(ranks)))
    ideal_gains = sorted(gains, reverse=True)[: min(num_relevant, k)]
    ideal = math.fsum(
        gain / math.log2(position + 1) for position, gain in enumerate(ideal_gains, start=1)
    )
    return dcg / ideal


@dataclass(frozen=True)
class QuestionScore:
    """Metrics for one question plus the ranking that produced them."""

    question: GoldQuestion
    ranks: tuple[int, ...]
    recall_at_k: dict[int, float]
    ndcg_at_k: dict[int, float]
    reciprocal_rank: float
    retrieved: tuple[RetrievedChunk, ...]


def score_question(
    question: GoldQuestion,
    hits: Sequence[RetrievedChunk],
    k_values: Iterable[int],
) -> QuestionScore:
    """Score one already-retrieved ranking."""
    ks = normalise_k_values(k_values)
    ranks = relevant_ranks(hits, question)
    num_relevant = len(question.pages)

    return QuestionScore(
        question=question,
        ranks=ranks,
        recall_at_k={k: recall_at_k(ranks, num_relevant, k) for k in ks},
        ndcg_at_k={k: ndcg_at_k(ranks, num_relevant, k) for k in ks},
        reciprocal_rank=reciprocal_rank(ranks),
        retrieved=tuple(hits),
    )


@dataclass(frozen=True)
class AggregateMetrics:
    """Mean metrics over a group of questions."""

    count: int
    recall_at_k: dict[int, float]
    mrr: float
    ndcg_at_k: dict[int, float]


def aggregate(scores: Sequence[QuestionScore], k_values: Iterable[int]) -> AggregateMetrics:
    """Average per-question metrics; every score must share the same cutoffs."""
    ks = normalise_k_values(k_values)
    if not scores:
        raise ValueError("cannot aggregate zero scores")

    count = len(scores)
    return AggregateMetrics(
        count=count,
        recall_at_k={k: sum(score.recall_at_k[k] for score in scores) / count for k in ks},
        mrr=sum(score.reciprocal_rank for score in scores) / count,
        ndcg_at_k={k: sum(score.ndcg_at_k[k] for score in scores) / count for k in ks},
    )
