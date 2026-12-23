"""Measure Postgres retrieval latency on the canonical gold questions.

Run from ``ai-service/`` with the seeded Postgres container available::

    uv run python scripts/bench_postgres.py
    uv run python scripts/bench_postgres.py --configs dense dense-rerank --repeats 5

Timings include embedding/query preparation, SQL round-trip, and (for rerank
configs) cross-encoder scoring. They are local library+service timings, not
end-to-end HTTP timings; the backend request path adds queueing and network.
"""

from __future__ import annotations

import argparse
import math
import statistics
import sys
import time
from pathlib import Path
from typing import cast

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.config import settings  # noqa: E402
from app.db import get_pool  # noqa: E402
from app.evaluation.dataset import load_gold  # noqa: E402
from app.reranking.reranker import CrossEncoderReranker  # noqa: E402
from app.retrieval.factory import (  # noqa: E402
    CONFIGS,
    PostgresConfig,
    build_postgres_index,
)
from app.schemas import AccessScope  # noqa: E402


def _percentile(values: list[float], percentile: float) -> float:
    ordered = sorted(values)
    index = max(0, math.ceil(percentile / 100.0 * len(ordered)) - 1)
    return ordered[index]


def _fmt_ms(value: float) -> str:
    return f"{value:.1f}"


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
    parser.add_argument("--top-k", type=int, default=5)
    parser.add_argument(
        "--repeats",
        type=int,
        default=3,
        help="timed searches per gold question (after one warmup)",
    )
    args = parser.parse_args(argv)

    if args.top_k <= 0 or args.repeats <= 0:
        parser.error("--top-k and --repeats must be positive")

    questions = load_gold(args.gold)
    scope = AccessScope(
        tenant_id=args.org_id,
        user_id="bench",
        allow_all=True,
    )
    pool = get_pool()
    reranker = CrossEncoderReranker() if any("rerank" in name for name in args.configs) else None

    print(f"gold  : {args.gold} ({len(questions)} questions)")
    print("store : postgres/pgvector")
    print(f"org   : {args.org_id}; top_k={args.top_k}; repeats={args.repeats}")
    print()
    print("config            n     p50 ms   p95 ms   p99 ms   mean ms")
    print("----------------  ----  -------  -------  -------  -------")

    try:
        for name in args.configs:
            config = cast(PostgresConfig, name)
            index = build_postgres_index(config, pool, reranker=reranker)
            index.search("warmup query", scope, top_k=args.top_k)
            samples: list[float] = []
            for _ in range(args.repeats):
                for question in questions:
                    started = time.perf_counter()
                    index.search(question.question, scope, top_k=args.top_k)
                    samples.append((time.perf_counter() - started) * 1000.0)

            print(
                f"{name:16s}  {len(samples):4d}  "
                f"{_fmt_ms(_percentile(samples, 50)):>7s}  "
                f"{_fmt_ms(_percentile(samples, 95)):>7s}  "
                f"{_fmt_ms(_percentile(samples, 99)):>7s}  "
                f"{_fmt_ms(statistics.fmean(samples)):>7s}"
            )
    finally:
        pool.close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
