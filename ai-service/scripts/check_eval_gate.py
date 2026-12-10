"""Fail when retrieval quality drops below the measured corpus-v2 floors.

Run from ``ai-service/`` after building the index::

    uv run python scripts/check_eval_gate.py
    uv run python scripts/check_eval_gate.py --configs dense hybrid

The gate is intentionally a floor, not a target: thresholds sit slightly below
the measured corpus-v2 numbers so model/library noise does not cause false
alarms, while a real regression (wrong scope, broken chunking, lost rerank
stage) fails CI. Every run uses the canonical ``gold_v3.jsonl`` and the
``corpus-v2`` index built from the fixed parser.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

# Allow ``python scripts/check_eval_gate.py`` from ``ai-service/`` without needing
# the project to be installed or PYTHONPATH to be set manually.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings  # noqa: E402
from app.evaluation.dataset import load_gold  # noqa: E402
from app.evaluation.metrics import AggregateMetrics  # noqa: E402
from app.evaluation.runner import evaluate  # noqa: E402
from app.reranking.reranker import CrossEncoderReranker, RerankedIndex  # noqa: E402
from app.retrieval.hybrid import HybridIndex  # noqa: E402
from app.retrieval.keyword_index import KeywordIndex  # noqa: E402
from app.retrieval.local_index import LocalIndex  # noqa: E402

CONFIGS = ("dense", "keyword", "hybrid", "dense-rerank", "hybrid-rerank")

FLOORS: dict[str, dict[str, float]] = {
    "dense": {
        "recall@1": 0.88,
        "recall@3": 0.92,
        "recall@5": 0.97,
        "mrr": 0.90,
        "ndcg@5": 0.92,
    },
    "keyword": {
        "recall@1": 0.76,
        "recall@3": 0.90,
        "recall@5": 0.93,
        "mrr": 0.84,
        "ndcg@5": 0.85,
    },
    "hybrid": {
        "recall@1": 0.86,
        "recall@3": 0.92,
        "recall@5": 0.94,
        "mrr": 0.90,
        "ndcg@5": 0.90,
    },
    "dense-rerank": {
        "recall@1": 0.87,
        "recall@3": 0.98,
        "recall@5": 0.98,
        "mrr": 0.92,
        "ndcg@5": 0.94,
    },
    "hybrid-rerank": {
        "recall@1": 0.87,
        "recall@3": 0.95,
        "recall@5": 0.95,
        "mrr": 0.91,
        "ndcg@5": 0.92,
    },
}


def _metric(metrics: AggregateMetrics, name: str) -> float:
    if name == "mrr":
        return metrics.mrr
    if name.startswith("recall@"):
        return metrics.recall_at_k[int(name.removeprefix("recall@"))]
    if name.startswith("ndcg@"):
        return metrics.ndcg_at_k[int(name.removeprefix("ndcg@"))]
    raise ValueError(f"unknown metric: {name}")


def _build_indexes(
    dense: LocalIndex,
    configs: tuple[str, ...],
) -> dict[str, object]:
    keyword = KeywordIndex(dense.chunks)
    hybrid = HybridIndex(
        dense,
        keyword,
        dense_k=settings.hybrid_dense_k,
        keyword_k=settings.hybrid_keyword_k,
        candidate_k=settings.hybrid_candidate_k,
        rrf_k=settings.hybrid_rrf_k,
    )

    indexes: dict[str, object] = {
        "dense": dense,
        "keyword": keyword,
        "hybrid": hybrid,
    }
    reranker = CrossEncoderReranker() if any("rerank" in name for name in configs) else None
    if "dense-rerank" in configs:
        indexes["dense-rerank"] = RerankedIndex(
            dense,
            reranker,
            candidate_k=settings.rerank_candidate_k,
        )
    if "hybrid-rerank" in configs:
        indexes["hybrid-rerank"] = RerankedIndex(
            hybrid,
            reranker,
            candidate_k=settings.hybrid_candidate_k,
        )
    return indexes


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--index",
        type=Path,
        default=settings.index_dir / "corpus.npz",
        help="dense index to load",
    )
    parser.add_argument(
        "--gold",
        type=Path,
        default=Path("data/eval/gold_v3.jsonl"),
        help="gold JSONL",
    )
    parser.add_argument(
        "--configs",
        nargs="+",
        choices=CONFIGS,
        default=list(CONFIGS),
        help="retrieval configurations to gate",
    )
    args = parser.parse_args(argv)

    try:
        dense = LocalIndex.load(args.index)
        questions = load_gold(args.gold)
    except (FileNotFoundError, ValueError) as exc:
        print(f"error: {exc}")
        return 1

    selected = tuple(args.configs)
    indexes = _build_indexes(dense, selected)
    print(f"gold: {args.gold} ({len(questions)} questions)")
    print(f"index: {args.index} ({len(dense.chunks)} chunks)")

    failures: list[str] = []
    for name in selected:
        report = evaluate(indexes[name], questions, k_values=(1, 3, 5))
        metrics = report.overall
        parts = []
        for metric_name, floor in FLOORS[name].items():
            actual = _metric(metrics, metric_name)
            status = "ok" if actual >= floor else "FAIL"
            parts.append(f"{metric_name}={actual:.3f} (>= {floor:.2f} {status})")
            if actual < floor:
                failures.append(f"{name}: {metric_name} {actual:.3f} < {floor:.2f}")
        print(f"  {name:13s} " + "  ".join(parts))

    if failures:
        print("\nGATE FAILED")
        for failure in failures:
            print(f"  - {failure}")
        return 1

    print("\ngate passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
