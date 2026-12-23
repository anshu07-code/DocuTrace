"""Fail when Postgres/pgvector retrieval drops below the measured floors.

Run from ``ai-service/`` with the seeded Postgres container available::

    uv run python scripts/check_eval_gate_postgres.py
    uv run python scripts/check_eval_gate_postgres.py --configs dense dense-rerank

This is deliberately separate from ``check_eval_gate.py``: Postgres FTS uses
``ts_rank`` rather than BM25, so the keyword/hybrid floors are lower. The
production answer path is ``dense-rerank``, built by the same factory the API
uses.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import cast

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings  # noqa: E402
from app.db import get_pool  # noqa: E402
from app.evaluation.dataset import load_gold  # noqa: E402
from app.evaluation.metrics import AggregateMetrics  # noqa: E402
from app.evaluation.runner import evaluate  # noqa: E402
from app.reranking.reranker import CrossEncoderReranker  # noqa: E402
from app.retrieval.factory import (  # noqa: E402
    CONFIGS,
    PostgresConfig,
    build_postgres_index,
)

FLOORS: dict[str, dict[str, float]] = {
    "dense": {
        "recall@1": 0.88,
        "recall@3": 0.92,
        "recall@5": 0.97,
        "mrr": 0.90,
        "ndcg@5": 0.92,
    },
    "keyword": {
        "recall@1": 0.72,
        "recall@3": 0.84,
        "recall@5": 0.87,
        "mrr": 0.78,
        "ndcg@5": 0.80,
    },
    "hybrid": {
        "recall@1": 0.82,
        "recall@3": 0.88,
        "recall@5": 0.92,
        "mrr": 0.86,
        "ndcg@5": 0.87,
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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--gold",
        type=Path,
        default=settings.data_dir / "eval" / "gold_v3.jsonl",
    )
    parser.add_argument(
        "--configs",
        nargs="+",
        choices=CONFIGS,
        default=list(CONFIGS),
    )
    parser.add_argument("--org-id", default="eval")
    args = parser.parse_args(argv)

    questions = load_gold(args.gold)
    pool = get_pool()
    reranker = CrossEncoderReranker() if any("rerank" in name for name in args.configs) else None

    failures: list[str] = []
    print(f"gold  : {args.gold} ({len(questions)} questions)")
    print("store : postgres/pgvector")
    print(f"org   : {args.org_id}")
    try:
        for name in args.configs:
            config = cast(PostgresConfig, name)
            index = build_postgres_index(config, pool, reranker=reranker)
            report = evaluate(
                index,
                questions,
                k_values=(1, 3, 5),
                tenant_id=args.org_id,
            )
            parts = []
            for metric_name, floor in FLOORS[name].items():
                actual = _metric(report.overall, metric_name)
                status = "ok" if actual >= floor else "FAIL"
                parts.append(f"{metric_name}={actual:.3f} (>= {floor:.2f} {status})")
                if actual < floor:
                    failures.append(f"{name}: {metric_name} {actual:.3f} < {floor:.2f}")
            print(f"  {name:13s} " + "  ".join(parts))
    finally:
        pool.close()

    if failures:
        print("\nGATE FAILED")
        for failure in failures:
            print(f"  - {failure}")
        return 1

    print("\ngate passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
