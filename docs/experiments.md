# Experiments log

One row per measured run. Never edit a historical row — add a new one.
Every row must be reproducible: config hash, commit sha, corpus version.

Rules:
- A result without a config hash and a corpus version is not a result.
- Negative results are kept. "Hybrid did not beat dense until X" is the most useful entry here.
- Rerank rows use the frozen dense/index hash `f2c166b7505d` plus explicit rerank parameters;
  the runner does not emit a composite retrieval hash yet.

| Date | Step | Config | Recall@1 | Recall@5 | MRR | nDCG@5 | p50 ms | Notes |
|---|---|---|---|---|---|---|---|---|
| 2026-12-10 | dense `baseline_v0` (structure, k=5) | cfg `f2c166b7505d`; corpus-v1 (5 docs, 264 chunks); HEAD `fb6b272` + Day 6 working tree | 0.900 | 1.000 | 0.942 | 0.956 | — | 30 gold Qs; 0 misses @5; 3 rank-1 misses (semantic confusion); no rerank/hybrid yet |
| 2026-12-10 | dense + cross-encoder rerank, depth 20 → 5 | cfg `f2c166b7505d` + rerank(`ms-marco-MiniLM-L-6-v2`, depth 20, max 512); corpus-v1 (5 docs, 264 chunks); HEAD `f803d56` + Day 7 working tree | 0.900 | 1.000 | 0.950 | 0.963 | 1300 | 30 gold Qs; R@3 1.000; fixes nist-02, regresses nist-05; bristol-05 4→2; attention-01 still 2; warm CPU latency |
| 2026-12-10 | dense + cross-encoder rerank, depth 10 → 5 | cfg `f2c166b7505d` + rerank(`ms-marco-MiniLM-L-6-v2`, depth 10, max 512); corpus-v1 (5 docs, 264 chunks); HEAD `f803d56` + Day 7 working tree | 0.900 | 1.000 | 0.950 | 0.963 | 725 | Same ordering as depth 20 on v1; free-tier latency option, not a quality win; all gold chunks already in dense top 5 |
