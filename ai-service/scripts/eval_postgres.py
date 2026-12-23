"""Evaluate Postgres retrieval against the gold set (Day 11)."""

from __future__ import annotations

import argparse
import sys
from pathlib import Path
from typing import cast

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.config import settings
from app.db import get_pool
from app.evaluation.dataset import load_gold
from app.evaluation.metrics import AggregateMetrics
from app.evaluation.runner import evaluate
from app.retrieval.factory import CONFIGS, PostgresConfig, build_postgres_index


def _print_metrics(label: str, metrics: AggregateMetrics) -> None:
    print(f"{label} (n={metrics.count})")
    for k, value in metrics.recall_at_k.items():
        print(f"  Recall@{k:<2}  {value:.3f}")
    print(f"  MRR        {metrics.mrr:.3f}")
    for k, value in metrics.ndcg_at_k.items():
        print(f"  nDCG@{k:<2}   {value:.3f}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", choices=CONFIGS, required=True)
    parser.add_argument(
        "--gold",
        type=Path,
        default=settings.data_dir / "eval" / "gold_v3.jsonl",
    )
    parser.add_argument("--org-id", default="eval")
    args = parser.parse_args(argv)

    questions = load_gold(args.gold)
    pool = get_pool()
    try:
        index = build_postgres_index(cast(PostgresConfig, args.config), pool)
        report = evaluate(
            index,
            questions,
            k_values=(1, 3, 5),
            tenant_id=args.org_id,
        )
    finally:
        pool.close()

    print(f"gold  : {args.gold} ({len(questions)} questions)")
    print("store : postgres/pgvector")
    print(f"config: {args.config}")
    print(f"org   : {args.org_id}")
    print(f"index : {report.index_size} chunks")
    print()
    _print_metrics("overall", report.overall)
    return 0


if __name__ == "__main__":
    sys.exit(main())
