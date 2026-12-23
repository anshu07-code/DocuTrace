# Retrieval evaluation — baseline_v0 → corpus-v2 (Day 9a + parser fix)

**Status:** measured 2026-12-10 · `gold_v1` 30 questions (frozen) + `gold_v2` 50 (historical) + `gold_v3` 50 (canonical) · 5 documents · corpus-v1 historical + corpus-v2 current · dense, BM25 keyword, hybrid RRF, and rerank rows.

DocuTrace is judged by whether the **right page** is retrieved, not by how fluent the
answer sounds. Day 6 froze `baseline_v0`; it is kept forever so later changes are
compared against numbers instead of intuition. Day 9a adds a larger gold set and the
first keyword/hybrid rows. A same-day parser fix then rebuilt the corpus as `corpus-v2`;
those results are the current baseline, while every `corpus-v1` row is preserved.

## Corpus and index

| Item | Value |
|---|---|
| Documents | 5 public PDFs, 167 pages |
| Chunks | 254 structure chunks in `corpus-v2` (400 target / 480 max / 80 overlap); 264 in historical `corpus-v1` |
| Embeddings | `BAAI/bge-small-en-v1.5`, 384-d, L2-normalized |
| Query prefix | BGE retrieval prefix on queries only |
| Index | `ai-service/data/index/corpus.npz` = `corpus-v2` (gitignored, reproducible); `corpus_v1.npz` is preserved locally for historical rows when present |
| Search | exact cosine, scope-filtered before ranking |
| Corpus version | `corpus-v2` current; `corpus-v1` rows kept historical and never edited |
| Dense config hash | `f2c166b7505d` |
| Canonical gold | `gold_v3.jsonl` (50 questions); `gold_v1` / `gold_v2` frozen |

```powershell
cd ai-service
uv run python -m app.cli index data/raw/attention_is_all_you_need.pdf `
  data/raw/it_acceptable_use_strathclyde.pdf `
  data/raw/nist_ai_risk_management_framework.pdf `
  data/raw/staff_handbook_borders.pdf `
  data/raw/travel_expenses_bristol.pdf --out data/index/corpus.npz
```

The current parser builds `corpus-v2` (254 chunks). Historical `corpus-v1` rows used the
pre-fix parser; their index artifact is not committed, but `data/index/corpus_v1.npz` is
preserved locally when present. Reproduce those rows from the commit that produced them.

## Gold set v1 (frozen)

File: `ai-service/data/eval/gold_v1.jsonl` — one JSON object per line.

| Document | Questions |
|---|---:|
| `it_acceptable_use_strathclyde` | 6 |
| `staff_handbook_borders` | 7 |
| `travel_expenses_bristol` | 8 |
| `nist_ai_risk_management_framework` | 5 |
| `attention_is_all_you_need` | 4 |
| **Total** | **30** |

Schema:

```json
{
  "id": "bristol-01",
  "question": "What is the maximum hotel rate per night in London?",
  "document_id": "travel_expenses_bristol",
  "pages": [48],
  "section": "11. Accommodation",
  "answer": "£350 per night per room.",
  "tags": ["travel", "hotel"]
}
```

- `pages` are 1-based; a question may list more than one page.
- `section` is the heading path entry that contains the answer.
- `answer` is a human verification hint. It is **not** used by the automatic scorer.
- Labels were authored from parsed chunk text and checked against the structure index;
  every gold page is covered by at least one real chunk.

`gold_v1` stays byte-identical. It is the frozen benchmark behind `baseline_v0` and the
Day 7 rerank rows.

## Gold set v2 (Day 9a)

File: `ai-service/data/eval/gold_v2.jsonl` — **50 questions**, 10 per document.
It is `gold_v1`’s 30 lines unchanged plus 20 additive questions; no existing label was
relabelled.

| Document | v1 | Added | v2 |
|---|---:|---:|---:|
| `it_acceptable_use_strathclyde` | 6 | 4 | 10 |
| `staff_handbook_borders` | 7 | 3 | 10 |
| `travel_expenses_bristol` | 8 | 2 | 10 |
| `nist_ai_risk_management_framework` | 5 | 5 | 10 |
| `attention_is_all_you_need` | 4 | 6 | 10 |
| **Total** | **30** | **20** | **50** |

The new questions were written from parsed chunks and verified against the real
structure index: every `document_id` + `pages` + `section` combination matched at least
one chunk. The additions broaden section coverage, not just question count. A few
NIST/Attention questions legitimately span two pages because the definition crosses a
page boundary. See the metric note below.

**Bias warning:** questions were written from the chunks, so lexical overlap is high.
Treat this as an optimistic benchmark, not an estimate of production quality. The target
is 50–100 questions; generation metrics and adversarial questions remain open.

## Gold set v3 (corpus-v2 canonical section)

File: `ai-service/data/eval/gold_v3.jsonl` — the same **50 questions** as `gold_v2`,
10 per document. It is byte-identical to `gold_v2` except for one line:
`strathclyde-05` uses the correctly spaced heading `5. Non-compliance` instead of the
fused `5.Non-compliance`.

Why the bump: `gold_v2` was authored against `corpus-v1`, where the parser had fused the
heading. The whitespace fix produces the canonical text, so keeping the old section string
would mark the correct chunk as irrelevant for that one question. The question, document,
pages, answer, and tags are unchanged; no semantic relabelling occurred.

- `gold_v1` and `gold_v2` stay byte-identical forever.
- `gold_v3` is the canonical set for `corpus-v2` and later.
- `strathclyde-05` is one of the original 30 questions, so `gold_v1` cannot be reused
  unchanged as the canonical corpus-v2 benchmark; the v1 file itself remains frozen.
- A unit test asserts that exactly one line differs and that the difference is only that
  section string.

## Relevance judgement

A retrieved chunk is relevant when **all** of these hold:

1. `hit.document_id == question.document_id`
2. the hit's page range intersects one of `question.pages`
3. when both a gold `section` and a chunk `heading_path` exist,
   `section ∈ heading_path`

Each gold page is counted at most once, even if several chunks cover it.

Why the section check: a single PDF page can contain several unrelated sections. Without
it, any chunk that merely spans the gold page would count as a hit. When a chunk has no
heading path (fixed/recursive chunking), the rule falls back to document + page so
cross-chunking comparisons remain possible.

Ablation on v1: page-only and page+section produced the same numbers
(R@1 0.900, R@3 0.967, R@5 1.000, MRR 0.942). The section check is retained for future
questions where a wrong section could otherwise outrank the right one.

## Metrics

Ranks are 1-based. Retrieval runs once at `top_k = max(k)` and every cutoff is scored
from the same ranking.

- **Recall@k** = fraction of gold pages covered by at least one hit in the top k.
- **MRR** = mean of `1 / rank` of the first relevant hit (0 if none).
- **nDCG@k** = `DCG@k / IDCG@k` with binary gain per gold page.

For one gold page: a rank-3 hit gives Recall@1 = 0, Recall@3 = 1, MRR = 1/3,
nDCG@3 = 1/log2(4) = 0.5.

### Multi-page hit rule (fixed during Day 9a)

Expanding to 50 questions exposed a metric bug: one chunk can span several gold pages.
The old scorer added only one rank for that hit, so a correct top-1 chunk covering two
gold pages still scored Recall@1 = 0.5. It also let nDCG exceed 1.0.

The scorer now credits **every** still-uncovered gold page a hit covers, all at that
hit’s rank. For nDCG, a hit that first covers `m` pages contributes gain `m` at its
rank; missing pages are gain-1 items in the ideal ranking. This keeps nDCG in `[0, 1]`
and makes page-level recall independent of whether one chunk or several chunks happened
to cover the answer.

The fix does not change any `gold_v1` number because every v1 label is single-page.
Regression tests cover both the duplicate-rank recall case and the bounded nDCG case.

## Retrieval configurations

Rows are split by corpus/gold version: the first block is historical `corpus-v1` +
`gold_v2`; the second is current `corpus-v2` + `gold_v3`. Both use dense config
`f2c166b7505d`; rerank rows add explicit cross-encoder parameters, and no composite
retrieval hash exists yet.

| Config | Parameters |
|---|---|
| `dense baseline_v0` | exact cosine, structure chunks |
| `keyword` | BM25, `k1=1.5`, `b=0.75`, lowercase alphanumeric tokens, no stemming |
| `hybrid` | dense top 30 + keyword top 30 → RRF top 40, `rrf_k=60` |
| `dense + rerank` | `cross-encoder/ms-marco-MiniLM-L-6-v2`, depth 10 → 5 (default) |
| `dense + rerank depth 20` | same model, depth 20 → 5 (sensitivity row) |
| `hybrid + rerank` | RRF 40 → cross-encoder → 5 |

## Results — baseline_v0 on gold_v1 (historical)

**Overall (n = 30)**

| Recall@1 | Recall@3 | Recall@5 | MRR | nDCG@5 |
|---:|---:|---:|---:|---:|
| **0.900** | **0.967** | **1.000** | **0.942** | **0.956** |

**By document**

| Document | n | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|
| `it_acceptable_use_strathclyde` | 6 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `staff_handbook_borders` | 7 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `travel_expenses_bristol` | 8 | 0.875 | 0.875 | 1.000 | 0.906 | 0.929 |
| `nist_ai_risk_management_framework` | 5 | 0.800 | 1.000 | 1.000 | 0.900 | 0.926 |
| `attention_is_all_you_need` | 4 | 0.750 | 1.000 | 1.000 | 0.875 | 0.908 |

**Misses at k=5: 0/30.** Every gold page is somewhere in the top 5.

## Results — corpus-v1 + gold_v2 (historical, n = 50)

| Config | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|
| **dense `baseline_v0`** | 0.860 | 0.960 | **1.000** | 0.919 | 0.939 |
| keyword (BM25) | 0.750 | 0.910 | 0.930 | 0.842 | 0.861 |
| hybrid (RRF 30 + 30 → 40) | **0.890** | 0.930 | 0.930 | 0.920 | 0.920 |
| **dense + rerank, depth 10 (default)** | 0.880 | **1.000** | **1.000** | **0.937** | **0.953** |
| dense + rerank, depth 20 | 0.880 | 0.980 | 0.980 | 0.930 | 0.943 |
| hybrid + rerank, depth 40 | 0.880 | 0.980 | 0.980 | 0.930 | 0.943 |
| hybrid + rerank, depth 10 | 0.860 | 0.950 | 0.950 | 0.910 | 0.918 |

**What wins (historical):** dense + rerank at depth 10. It is the only configuration with R@3 and
R@5 both 1.000, and it also improves R@1 (0.860 → 0.880), MRR, and nDCG@5 over dense.
The hybrid row has the best R@1 but loses R@3/R@5; keyword-only is clearly weaker.
Depth 20 and hybrid+rerank-40 tie at R@5 0.980, below depth 10.

**Misses at k=5:** dense 0/50; dense+rerank depth 10 **0/50**; keyword 4/50; hybrid 4/50;
hybrid+rerank 1/50 (`bristol-10`).

### Dense, by document (corpus-v1, n = 50)

| Document | n | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|
| `attention_is_all_you_need` | 10 | 0.700 | 1.000 | 1.000 | 0.850 | 0.889 |
| `it_acceptable_use_strathclyde` | 10 | 0.900 | 1.000 | 1.000 | 0.950 | 0.963 |
| `nist_ai_risk_management_framework` | 10 | 0.900 | 1.000 | 1.000 | 0.950 | 0.963 |
| `staff_handbook_borders` | 10 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `travel_expenses_bristol` | 10 | 0.800 | 0.800 | 1.000 | 0.845 | 0.882 |

### Dense + rerank depth 10, by document (corpus-v1, n = 50)

| Document | n | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|
| `attention_is_all_you_need` | 10 | 0.800 | 1.000 | 1.000 | 0.900 | 0.926 |
| `it_acceptable_use_strathclyde` | 10 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `nist_ai_risk_management_framework` | 10 | 0.800 | 1.000 | 1.000 | 0.900 | 0.926 |
| `staff_handbook_borders` | 10 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `travel_expenses_bristol` | 10 | 0.800 | 1.000 | 1.000 | 0.883 | 0.913 |

## Rank-1 analysis (corpus-v1, gold_v2)

Dense misses top-1 on 7/50; dense+rerank depth 10 misses on 6/50. The patterns are
mostly fine-grained distinctions inside a document, not wrong-document retrieval:

- **`bristol-05` — team lunch** still ranks the Borders *Subsistence Allowance* chunk
  first. The policy distinction (annual event vs individual subsistence) is not in the
  query. Reranking moves it closer but not to rank 1.
- **`nist-02` — definition of risk** ranks the Executive Summary’s definition of an
  *AI system* first. Both passages define something and share “AI RMF”.
- **`attention-01` / `attention-08`** are weakened by fused text
  (`Theencoderiscomposedof...`); architecture sections share “encoder”, “decoder”,
  “layers”, and “feed-forward”.
- **`bristol-10` — laptop broken abroad** ranks generic IT-equipment guidance above the
  precise “outside of country” section. At rerank depth 20 this becomes a top-5 miss;
  depth 10 avoids that distractor (see `docs/reranking.md`).
- **`nist-09` — GOVERN** ranks the parent `5. AI RMF Core` chunk first; the strict section
  check does not count it, but the `5.1 Govern` child is in the top 3, so R@3 remains 1.0.

## Results — corpus-v2 + gold_v3 (current, n = 50)

`corpus-v2` fixes the missing-space extraction: 254 chunks instead of 264, canonical
heads such as `5. Non-compliance`, and normal word boundaries for BM25 and the
cross-encoder.

| Config | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|
| dense `baseline_v0` | **0.900** | 0.940 | 0.980 | 0.929 | 0.942 |
| keyword (BM25) | 0.790 | 0.930 | 0.950 | 0.871 | 0.886 |
| hybrid (RRF 30 + 30 → 40) | 0.890 | 0.950 | 0.960 | 0.930 | 0.935 |
| **dense + rerank, depth 10 (default)** | **0.900** | **1.000** | **1.000** | **0.947** | **0.960** |
| dense + rerank, depth 20 | **0.900** | 0.980 | 0.980 | 0.940 | 0.950 |
| hybrid + rerank, depth 40 | **0.900** | 0.980 | 0.980 | 0.940 | 0.950 |

**What wins:** dense + rerank at depth 10 remains the only configuration with R@3 and
R@5 both 1.000. It also has the best MRR (0.947) and nDCG@5 (0.960). The parser fix
raises dense R@1 from 0.860 to 0.900, but dense R@5 slips from 1.000 to 0.980 because of
one `attention-08` miss; reranking recovers it. Depth 20 and hybrid+rerank-40 tie at
R@5 0.980 and remain below depth 10.

Keyword/hybrid are still weaker than dense, but the gap is no longer dominated by fused
text: keyword R@1 rises 0.750 → 0.790 and R@5 0.930 → 0.950; hybrid R@5 rises
0.930 → 0.960. A fair lexical comparison is now possible, and it still does not beat
dense + rerank.

**Misses at k=5:** dense 1/50 (`attention-08`); dense+rerank depth 10 **0/50**; keyword
3/50 (`nist-02`, `nist-09`, `bristol-10`); hybrid 2/50 (`nist-02`, `bristol-10`); depth
20 and hybrid+rerank 1/50 (`bristol-10`).

### Dense, by document (corpus-v2, n = 50)

| Document | n | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|
| `attention_is_all_you_need` | 10 | 0.800 | 0.900 | 0.900 | 0.850 | 0.863 |
| `it_acceptable_use_strathclyde` | 10 | 0.900 | 1.000 | 1.000 | 0.950 | 0.963 |
| `nist_ai_risk_management_framework` | 10 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `staff_handbook_borders` | 10 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `travel_expenses_bristol` | 10 | 0.800 | 0.800 | 1.000 | 0.845 | 0.882 |

NIST is now perfect for dense retrieval. Attention is the only document with a top-5
miss; the correct feed-forward chunk exists but falls outside the dense top 5.

### Dense + rerank depth 10, by document (corpus-v2, n = 50)

| Document | n | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|
| `attention_is_all_you_need` | 10 | 0.900 | 1.000 | 1.000 | 0.950 | 0.963 |
| `it_acceptable_use_strathclyde` | 10 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `nist_ai_risk_management_framework` | 10 | 0.800 | 1.000 | 1.000 | 0.900 | 0.926 |
| `staff_handbook_borders` | 10 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `travel_expenses_bristol` | 10 | 0.800 | 1.000 | 1.000 | 0.883 | 0.913 |

The reranker fixes Attention and Strathclyde rank-1 errors, but lowers NIST R@1 from
1.000 to 0.800. It is not monotonic: it promotes the right sections, sometimes above the
specific chunk the strict section check requires.

## Rank-1 analysis (corpus-v2, gold_v3)

Dense and rerank depth 10 both miss top-1 on 5/50, but not the same five:

- **Dense:** `bristol-05`, `strathclyde-07`, `bristol-10`, `attention-06`,
  `attention-08`.
- **Dense + rerank:** `bristol-05`, `nist-05`, `bristol-10`, `nist-09`,
  `attention-09`.

Reranking fixes `strathclyde-07`, `attention-06`, and `attention-08` (including the only
dense top-5 miss), while introducing `nist-05`, `nist-09`, and `attention-09`. With
fused text gone, these are clearly semantic/fine-grained failures:

- **`bristol-05` — team lunch:** the Borders *Subsistence Allowance* chunk still outranks
  Bristol’s *Social events* answer. The query does not express the annual-event vs
  individual-subsistence distinction.
- **`bristol-10` — laptop broken abroad:** the generic IT-equipment chunk still wins rank
  1 at depth 10, while the correct “outside of country” chunk is in the top 3. Depth 20
  makes it a top-5 miss because of extra generic distractors; see `docs/reranking.md`.
- **`nist-05` — AI RMF profiles:** two profile chunks from the same section compete;
  the cross-encoder prefers the cross-sectoral discussion over the use-case definition.
- **`nist-09` — GOVERN:** the parent `5. AI RMF Core` chunk wins rank 1; the strict
  section check requires the `5.1 Govern` child, which is still in the top 3.
- **`attention-09` — positional encoding:** *Applications of Attention* and *Positional
  Encoding* both discuss position/order; the reranker picks the wrong one.

The important change is what disappeared: no failure above is caused by
`Theencoderiscomposedof...`-style extraction. The remaining errors are the kind that a
better query, reranker, or hybrid signal can address.

## Why keyword/hybrid did not beat dense yet

In the historical `corpus-v1` block, BM25 alone reached R@1 0.750; RRF raised R@1 to
0.890 but lowered R@5 from 1.000 to 0.930. The main cause was the PDF extraction bug:
NIST and Attention contained words joined without spaces, so lexical matching could not
see `risk`, `govern`, `encoder`, etc. as separate terms.

That hypothesis has now been tested. `corpus-v2` restores spaces, and keyword/hybrid both
improve (keyword R@1 0.750 → 0.790, R@5 0.930 → 0.950; hybrid R@5 0.930 → 0.960).
They still do not beat dense + rerank depth 10. The parser fix was necessary for a fair
comparison, but it did not make lexical retrieval the winner.

## Postgres/pgvector (Day 11, n = 50)

Day 11 moves the retrieval store from the local `.npz` index to PostgreSQL 16.16 +
pgvector 1.0.0. The corpus and questions are unchanged: `corpus-v2` (5 documents, 254
chunks) and `gold_v3` (50 questions). The database was seeded from `corpus.npz` so the
local and Postgres runs are directly comparable.

| Config | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|
| dense (pgvector cosine) | 0.900 | 0.940 | 0.980 | 0.929 | 0.942 |
| dense + rerank depth 10 | 0.900 | 1.000 | 1.000 | 0.947 | 0.960 |
| keyword (Postgres FTS) | 0.750 | 0.880 | 0.900 | 0.821 | 0.841 |
| hybrid RRF | 0.860 | 0.920 | 0.960 | 0.899 | 0.914 |
| hybrid + rerank depth 40 | 0.900 | 0.980 | 0.980 | 0.940 | 0.950 |

Store settings: HNSW (`m=16`, `ef_construction=64`, `ef_search=100`), FTS
`ts_config=english`, `websearch_to_tsquery` output OR-joined, and `ts_rank` (not
`ts_rank_cd`). Scope is applied in SQL before ANN/FTS ordering; empty `document_ids`
returns nothing.

Dense and dense+rerank reproduce the local numbers **exactly**. That is the important
integration check: seeding, float32 vector encoding, `AccessScope` filtering, and cosine
ordering are correct. Hybrid is close to local RRF because the dense signal carries the
fusion. Keyword is lower than local BM25 because Postgres `ts_rank` does not use
corpus-wide IDF and applies English stemming/stopwords; local BM25 uses `k1=1.5`,
`b=0.75`, and IDF. This is an expected engine difference, not a seeding bug, and
keyword-only remains a diagnostic baseline rather than the production answer path.

Retrieval p50 was not measured in the Day 11 run; store-level p50/p95 belongs with the
Day 10 metrics and the backend request path. Day 13 added a repeatable local benchmark
(50 gold questions, 3 timed searches each, `top_k=5`, one warmup per config, CPU-only):

| Config | n | p50 | p95 | p99 | mean |
|---|---:|---:|---:|---:|---:|
| dense | 150 | 48.8 ms | 58.6 ms | 72.8 ms | 49.8 ms |
| keyword | 150 | 10.5 ms | 17.6 ms | 21.0 ms | 11.1 ms |
| hybrid | 150 | 62.9 ms | 81.2 ms | 114.8 ms | 65.0 ms |
| dense + rerank depth 10 | 150 | 996.5 ms | 1069.0 ms | 1168.8 ms | 956.6 ms |
| hybrid + rerank depth 40 | 150 | 3238.4 ms | 3905.1 ms | 4191.1 ms | 3204.2 ms |

Timings include query embedding, SQL round-trip, and rerank scoring. The cross-encoder
dominates. At Day 13 the configured production answer path was `hybrid-rerank`, CPU-bound
at ~3.2 s p50 on this laptop. On 2026-12-22 the active path was switched to
`dense-rerank` (depth 10): it is both the best-quality row (R@3/R@5 1.000, MRR 0.947,
nDCG@5 0.960) and ~3.2x faster at ~1.0 s p50. `hybrid-rerank` remains available as a
measured config. Before public launch the backend must monitor end-to-end p95 and the AI
service should evaluate ONNX/int8 if the product target is stricter. Do not lower the
depth below 10 silently: depth 10 is part of the measured winning row above.

## What this proves — and what it does not

**Proves**

- The parse → structure chunk → embed → scope-filtered dense retrieval path works on a
  mixed real-world corpus, before and after the parser fix.
- The same path reproduces on PostgreSQL + pgvector: dense and dense+rerank match local
  exactly, so the production store is not silently changing rankings.
- On the current 50 questions, dense finds 49/50 gold pages in the top 5; dense+rerank
  depth 10 puts every gold page in the top 3, with R@1 0.900 / MRR 0.947 / nDCG@5 0.960.
- The PDF span whitespace fix was real and measurable: NIST dense R@1 moved 0.900 → 1.000,
  and keyword/hybrid improved once tokens stopped fusing.
- Keyword, hybrid RRF, and both rerank depths are measured and reproducible; negative
  results are kept.
- The evaluation harness is deterministic and offline (no Gemini calls), and the CI gate
  checks the measured floors.

**Does not prove**

- Production quality: 50 questions, 5 documents, authored against the chunks.
- Answer correctness or citation faithfulness (Day 5 tests cover the contract, not
  factuality).
- Permission isolation under real tenants (unit tests cover `AccessScope`, not the
  backend).
- That hybrid can never beat dense+rerank; that is the result on this corpus and gold set,
  not a universal law.

## Reproduce

```powershell
cd ai-service
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v3.jsonl
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v3.jsonl --keyword
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v3.jsonl --hybrid
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v3.jsonl --rerank
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v3.jsonl --rerank --candidate-k 20
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v3.jsonl --hybrid --rerank
uv run python scripts/check_eval_gate.py
uv run pytest tests/test_evaluation.py tests/test_keyword_hybrid.py -q
```

Postgres/pgvector rows:

```powershell
cd ai-service
docker compose -f ../docker-compose.yml up -d postgres
docker compose -f ../docker-compose.yml exec -T postgres psql -U docutrace -d docutrace `
  -f /docker-entrypoint-initdb.d/0001_chunks.sql
uv run python scripts/seed_postgres.py --index data/index/corpus.npz
uv run python scripts/eval_postgres.py --config dense
uv run python scripts/eval_postgres.py --config keyword
uv run python scripts/eval_postgres.py --config hybrid
uv run python scripts/eval_postgres.py --config dense-rerank
uv run python scripts/eval_postgres.py --config hybrid-rerank
uv run python scripts/check_eval_gate_postgres.py
uv run python scripts/bench_postgres.py
```

`0001_chunks.sql` is idempotent, so re-applying it is safe. `seed_postgres.py` replaces
the `org_id='eval'`, `version_id='v1'` rows for the five corpus-v2 documents.

Expected: 50 questions; dense R@1 0.900 / R@5 0.980; dense+rerank depth 10 R@1 0.900 /
R@3 1.000 / R@5 1.000; Postgres gate passes; evaluation + keyword/hybrid tests pass.
`bench_postgres.py` is a measurement, not a gate, and its absolute timings depend on the
host CPU.

Historical `corpus-v1` rows can be reproduced with
`--index data/index/corpus_v1.npz --gold data/eval/gold_v2.jsonl` when that local artifact
is present; otherwise check out the commit that produced them.

## CI regression gate

`scripts/check_eval_gate.py` runs the five retrieval configurations on `gold_v3` and
fails if any metric drops below its `corpus-v2` floor. Floors sit slightly below the
measured numbers to absorb model/library noise, while a broken scope, chunker, fusion, or
rerank stage fails. `.github/workflows/ai-eval.yml` rebuilds `corpus.npz` (now
`corpus-v2`) from the committed PDFs, runs lint and unit tests, then runs the gate.

Postgres/pgvector floors are intentionally separate from the local floors. The current CI
job still runs the local `.npz` gate; `scripts/check_eval_gate_postgres.py` implements the
Postgres gate and is ready to wire in when CI has a pgvector service. These are the agreed
Day 11 floors:

| Postgres config | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|
| dense | 0.880 | 0.920 | 0.970 | 0.900 | 0.920 |
| dense + rerank depth 10 | 0.870 | 0.980 | 0.980 | 0.920 | 0.940 |
| keyword | 0.720 | 0.840 | 0.870 | 0.780 | 0.800 |
| hybrid RRF | 0.820 | 0.880 | 0.920 | 0.860 | 0.870 |
| hybrid + rerank depth 40 | 0.870 | 0.950 | 0.950 | 0.910 | 0.920 |

The keyword floors are lower because `ts_rank` is not BM25; do not copy local BM25 floors
onto Postgres FTS.

## Next

- **Parser/`corpus-v2`: done.** The whitespace fix, regression tests, 254-chunk rebuild,
  `gold_v3` canonicalisation, and remeasurement are complete; `corpus-v1` rows remain
  historical.
- **Keyword/hybrid revisit: done.** Spaces improved BM25/RRF, but dense+rerank still wins;
  Postgres FTS has now been measured and is lower than local BM25 for the expected engine
  reasons (`ts_rank` has no corpus IDF, uses English stemming).
- **Day 11: done.** pgvector + Postgres FTS + RRF are implemented and measured on
  `corpus-v2`; dense and dense+rerank reproduce local exactly. Postgres-specific floors
  are recorded above.
- **Day 12: done.** LangGraph orchestrates retrieval → sufficiency → generate/abstain;
  citations are attached in the generate step and no Gemini call happens on empty evidence.
- **Day 13: done.** The internal FastAPI surface exposes `/v1/search`, `/v1/answer`, and
  `/v1/answer/stream` (SSE); the Postgres gate script and CPU latency benchmark are
  recorded above. The backend is still the only authorization authority.
- **Day 14+:** backend auth, organizations, RBAC, document ingestion, and the UI. P2 items
  (RAGAS/DeepEval, k6, analytics, DOCX outline, bulk upload, per-document permissions,
  conversation management, advanced settings) start only after the P0 end-to-end path is
  green.
- Never edit a measured row; add a new one. Never silently relabel a gold question; bump
  the file and record why.
