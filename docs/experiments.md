# Experiments log

One row per measured run. Never edit a historical row — add a new one.
Every row must be reproducible: config hash, commit sha, corpus version.

Rules:
- A result without a config hash and a corpus version is not a result.
- Negative results are kept. "Hybrid did not beat dense until X" is the most useful entry here.
- Rerank rows use the frozen dense/index hash `f2c166b7505d` plus explicit rerank parameters;
  keyword/hybrid rows use the same hash plus explicit BM25/RRF parameters; the runner does
  not emit a composite retrieval hash yet.
- Day 9a metric rows use the multi-page-aware scorer; `gold_v1` numbers are unchanged.
- `corpus-v2` rows use `gold_v3` (same 50 questions as `gold_v2`, with only
  `strathclyde-05`'s section canonicalised to `5. Non-compliance`). `corpus-v2` fixes the
  PDF span whitespace bug; `corpus-v1` rows below remain historical and are not edited.

| Date | Step | Config | Recall@1 | Recall@5 | MRR | nDCG@5 | p50 ms | Notes |
|---|---|---|---|---|---|---|---|---|
| 2026-12-10 | dense `baseline_v0` (structure, k=5) | cfg `f2c166b7505d`; corpus-v1 (5 docs, 264 chunks); HEAD `fb6b272` + Day 6 working tree | 0.900 | 1.000 | 0.942 | 0.956 | — | 30 gold Qs; 0 misses @5; 3 rank-1 misses (semantic confusion); no rerank/hybrid yet |
| 2026-12-10 | dense + cross-encoder rerank, depth 20 → 5 | cfg `f2c166b7505d` + rerank(`ms-marco-MiniLM-L-6-v2`, depth 20, max 512); corpus-v1 (5 docs, 264 chunks); HEAD `f803d56` + Day 7 working tree | 0.900 | 1.000 | 0.950 | 0.963 | 1300 | 30 gold Qs; R@3 1.000; fixes nist-02, regresses nist-05; bristol-05 4→2; attention-01 still 2; warm CPU latency |
| 2026-12-10 | dense + cross-encoder rerank, depth 10 → 5 | cfg `f2c166b7505d` + rerank(`ms-marco-MiniLM-L-6-v2`, depth 10, max 512); corpus-v1 (5 docs, 264 chunks); HEAD `f803d56` + Day 7 working tree | 0.900 | 1.000 | 0.950 | 0.963 | 725 | Same ordering as depth 20 on v1; free-tier latency option, not a quality win; all gold chunks already in dense top 5 |
| 2026-12-10 | dense `baseline_v0` on expanded set | cfg `f2c166b7505d`; corpus-v1 (5 docs, 264 chunks); HEAD `9d9edd1` + Day 9a working tree; metric v2 (multi-page credit) | 0.860 | 1.000 | 0.919 | 0.939 | 20 | 50 gold Qs (`gold_v2`); R@3 0.960; 0 misses @5; 7 rank-1 misses; does not replace the frozen 30-Q baseline |
| 2026-12-10 | keyword BM25 on expanded set | cfg `f2c166b7505d` + BM25(`k1=1.5`, `b=0.75`, no stemming); corpus-v1; HEAD `9d9edd1` + Day 9a working tree | 0.750 | 0.930 | 0.842 | 0.861 | 0.7 | 50 gold Qs; R@3 0.910; 4 misses @5; fused NIST/Attention text hurts lexical matching |
| 2026-12-10 | hybrid RRF on expanded set | cfg `f2c166b7505d` + hybrid(dense 30, keyword 30, RRF 40, `rrf_k=60`); corpus-v1; HEAD `9d9edd1` + Day 9a working tree | 0.890 | 0.930 | 0.920 | 0.920 | 22 | 50 gold Qs; R@3 0.930; 4 misses @5; best R@1 but loses R@5 vs dense; negative result kept |
| 2026-12-10 | dense + rerank depth 10 on expanded set | cfg `f2c166b7505d` + rerank(`ms-marco-MiniLM-L-6-v2`, depth 10, max 512); corpus-v1; HEAD `9d9edd1` + Day 9a working tree | 0.880 | 1.000 | 0.937 | 0.953 | 622 | 50 gold Qs; R@3 1.000; 0 misses @5; new default depth; 6 rank-1 misses |
| 2026-12-10 | dense + rerank depth 20 on expanded set | cfg `f2c166b7505d` + rerank(`ms-marco-MiniLM-L-6-v2`, depth 20, max 512); corpus-v1; HEAD `9d9edd1` + Day 9a working tree | 0.880 | 0.980 | 0.930 | 0.943 | 1165 | 50 gold Qs; R@3 0.980; bristol-10 falls out of top 5 because the larger pool adds generic IT distractors |
| 2026-12-10 | hybrid + rerank depth 40 on expanded set | cfg `f2c166b7505d` + hybrid(dense 30, keyword 30, RRF 40) + rerank(depth 40, max 512); corpus-v1; HEAD `9d9edd1` + Day 9a working tree | 0.880 | 0.980 | 0.930 | 0.943 | 2260 | 50 gold Qs; R@3 0.980; 1 miss @5 (`bristol-10`); ties dense+rerank-20, no quality gain over it |
| 2026-12-10 | dense on `corpus-v2` | cfg `f2c166b7505d`; corpus-v2 (5 docs, 254 chunks; PDF span whitespace fix); HEAD `99c9f7b` + parser-fix working tree | 0.900 | 0.980 | 0.929 | 0.942 | 27 | 50 gold Qs (`gold_v3`); R@3 0.940; 1 miss @5 (`attention-08`); 5 rank-1 misses; NIST now 1.000 R@1; `gold_v3` changes only `strathclyde-05` section whitespace |
| 2026-12-10 | keyword BM25 on `corpus-v2` | cfg `f2c166b7505d` + BM25(`k1=1.5`, `b=0.75`, no stemming); corpus-v2; HEAD `99c9f7b` + parser-fix working tree | 0.790 | 0.950 | 0.871 | 0.886 | 1 | 50 gold Qs; R@3 0.930; 3 misses @5 (`nist-02`, `nist-09`, `bristol-10`); improves over corpus-v1 (0.750 / 0.930) but still below dense |
| 2026-12-10 | hybrid RRF on `corpus-v2` | cfg `f2c166b7505d` + hybrid(dense 30, keyword 30, RRF 40, `rrf_k=60`); corpus-v2; HEAD `99c9f7b` + parser-fix working tree | 0.890 | 0.960 | 0.930 | 0.935 | 28 | 50 gold Qs; R@3 0.950; 2 misses @5 (`nist-02`, `bristol-10`); no longer a large R@5 loss vs dense, but rerank still wins |
| 2026-12-10 | dense + rerank depth 10 on `corpus-v2` | cfg `f2c166b7505d` + rerank(`ms-marco-MiniLM-L-6-v2`, depth 10, max 512); corpus-v2; HEAD `99c9f7b` + parser-fix working tree | 0.900 | 1.000 | 0.947 | 0.960 | 798 | 50 gold Qs; R@3 1.000; 0 misses @5; current best config; default depth unchanged |
| 2026-12-10 | dense + rerank depth 20 on `corpus-v2` | cfg `f2c166b7505d` + rerank(`ms-marco-MiniLM-L-6-v2`, depth 20, max 512); corpus-v2; HEAD `99c9f7b` + parser-fix working tree | 0.900 | 0.980 | 0.940 | 0.950 | 1481 | 50 gold Qs; R@3 0.980; 1 miss @5 (`bristol-10`); loses to depth 10 again |
| 2026-12-10 | hybrid + rerank depth 40 on `corpus-v2` | cfg `f2c166b7505d` + hybrid(dense 30, keyword 30, RRF 40) + rerank(depth 40, max 512); corpus-v2; HEAD `99c9f7b` + parser-fix working tree | 0.900 | 0.980 | 0.940 | 0.950 | 2551 | 50 gold Qs; R@3 0.980; 1 miss @5 (`bristol-10`); ties dense+rerank-20, no gain over depth 10 |
