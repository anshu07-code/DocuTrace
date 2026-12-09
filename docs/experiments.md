# Experiments log

One row per measured run. Never edit a historical row — add a new one.
Every row must be reproducible: config hash, commit sha, corpus version.

Rules:
- A result without a config hash and a corpus version is not a result.
- Negative results are kept. "Hybrid did not beat dense until X" is the most useful entry here.

| Date | Step | Config | Recall@1 | Recall@5 | MRR | nDCG@5 | p50 ms | Notes |
|---|---|---|---|---|---|---|---|---|
| 2026-12-10 | dense `baseline_v0` (structure, k=5) | cfg `f2c166b7505d`; corpus-v1 (5 docs, 264 chunks); HEAD `fb6b272` + Day 6 working tree | 0.900 | 1.000 | 0.942 | 0.956 | — | 30 gold Qs; 0 misses @5; 3 rank-1 misses (semantic confusion); no rerank/hybrid yet |
