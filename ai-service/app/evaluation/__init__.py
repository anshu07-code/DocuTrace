"""Retrieval evaluation: gold labels, metrics, and baseline runs."""

from app.evaluation.dataset import GoldQuestion, load_gold
from app.evaluation.metrics import (
    AggregateMetrics,
    QuestionScore,
    aggregate,
    is_relevant,
    ndcg_at_k,
    normalise_k_values,
    recall_at_k,
    reciprocal_rank,
    relevant_ranks,
    score_question,
)
from app.evaluation.runner import EvalReport, SearchIndex, evaluate, misses

__all__ = [
    "AggregateMetrics",
    "EvalReport",
    "GoldQuestion",
    "QuestionScore",
    "SearchIndex",
    "aggregate",
    "evaluate",
    "is_relevant",
    "load_gold",
    "misses",
    "ndcg_at_k",
    "normalise_k_values",
    "recall_at_k",
    "reciprocal_rank",
    "relevant_ranks",
    "score_question",
]
