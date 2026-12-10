# Retrieval evaluation — baseline_v0 → gold_v2 (Day 9a)

**Status:** measured 2026-12-10 · `gold_v1` 30 questions (frozen) + `gold_v2` 50 questions · 5 documents · dense, BM25 keyword, hybrid RRF, and rerank rows.

DocuTrace is judged by whether the **right page** is retrieved, not by how fluent the
answer sounds. Day 6 froze `baseline_v0`; it is kept forever so later changes are
compared against numbers instead of intuition. Day 9a adds a larger gold set and the
first keyword/hybrid rows.

## Corpus and index

| Item | Value |
|---|---|
| Documents | 5 public PDFs, 167 pages |
| Chunks | 264 structure chunks (400 target / 480 max / 80 overlap) |
| Embeddings | `BAAI/bge-small-en-v1.5`, 384-d, L2-normalized |
| Query prefix | BGE retrieval prefix on queries only |
| Index | `ai-service/data/index/corpus.npz` (gitignored, reproducible) |
| Search | exact cosine, scope-filtered before ranking |
| Corpus version | `corpus-v1` (same processed/indexed snapshot for every row below) |
| Dense config hash | `f2c166b7505d` |

```powershell
cd ai-service
uv run python -m app.cli index data/raw/attention_is_all_you_need.pdf `
  data/raw/it_acceptable_use_strathclyde.pdf `
  data/raw/nist_ai_risk_management_framework.pdf `
  data/raw/staff_handbook_borders.pdf `
  data/raw/travel_expenses_bristol.pdf --out data/index/corpus.npz
```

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

All rows use `corpus-v1` / dense config `f2c166b7505d`. Rerank rows add explicit
cross-encoder parameters; no composite retrieval hash exists yet.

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

## Results — gold_v2 (n = 50)

| Config | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|
| **dense `baseline_v0`** | 0.860 | 0.960 | **1.000** | 0.919 | 0.939 |
| keyword (BM25) | 0.750 | 0.910 | 0.930 | 0.842 | 0.861 |
| hybrid (RRF 30 + 30 → 40) | **0.890** | 0.930 | 0.930 | 0.920 | 0.920 |
| **dense + rerank, depth 10 (default)** | 0.880 | **1.000** | **1.000** | **0.937** | **0.953** |
| dense + rerank, depth 20 | 0.880 | 0.980 | 0.980 | 0.930 | 0.943 |
| hybrid + rerank, depth 40 | 0.880 | 0.980 | 0.980 | 0.930 | 0.943 |
| hybrid + rerank, depth 10 | 0.860 | 0.950 | 0.950 | 0.910 | 0.918 |

**What wins:** dense + rerank at depth 10. It is the only configuration with R@3 and
R@5 both 1.000, and it also improves R@1 (0.860 → 0.880), MRR, and nDCG@5 over dense.
The hybrid row has the best R@1 but loses R@3/R@5; keyword-only is clearly weaker.
Depth 20 and hybrid+rerank-40 tie at R@5 0.980, below depth 10.

**Misses at k=5:** dense 0/50; dense+rerank depth 10 **0/50**; keyword 4/50; hybrid 4/50;
hybrid+rerank 1/50 (`bristol-10`).

### Dense, by document (n = 50)

| Document | n | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|
| `attention_is_all_you_need` | 10 | 0.700 | 1.000 | 1.000 | 0.850 | 0.889 |
| `it_acceptable_use_strathclyde` | 10 | 0.900 | 1.000 | 1.000 | 0.950 | 0.963 |
| `nist_ai_risk_management_framework` | 10 | 0.900 | 1.000 | 1.000 | 0.950 | 0.963 |
| `staff_handbook_borders` | 10 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `travel_expenses_bristol` | 10 | 0.800 | 0.800 | 1.000 | 0.845 | 0.882 |

### Dense + rerank depth 10, by document (n = 50)

| Document | n | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|
| `attention_is_all_you_need` | 10 | 0.800 | 1.000 | 1.000 | 0.900 | 0.926 |
| `it_acceptable_use_strathclyde` | 10 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `nist_ai_risk_management_framework` | 10 | 0.800 | 1.000 | 1.000 | 0.900 | 0.926 |
| `staff_handbook_borders` | 10 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `travel_expenses_bristol` | 10 | 0.800 | 1.000 | 1.000 | 0.883 | 0.913 |

## Rank-1 analysis (gold_v2)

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

## Why keyword/hybrid did not beat dense yet

The keyword and hybrid rows are measured, not assumed. BM25 alone reaches R@1 0.750;
RRF raises R@1 to 0.890 but lowers R@5 from 1.000 to 0.930. The main cause is the known
PDF extraction bug: NIST and Attention pages contain words joined without spaces, so
lexical matching cannot see `risk`, `govern`, `encoder`, etc. as separate terms. Dense
BGE is robust enough to route to the right section; BM25 is not.

Do **not** tune the gold labels to hide this. The parser fix changes text → tokens →
chunk boundaries → embeddings, so it requires `corpus-v2` and new baseline rows. It is
the prerequisite for a fair keyword/hybrid comparison.

## What this proves — and what it does not

**Proves**

- The parse → structure chunk → embed → scope-filtered dense retrieval path works on a
  mixed real-world corpus.
- On 50 questions, dense finds every gold page in the top 5; dense+rerank depth 10 puts
  every gold page in the top 3, with R@1 0.880 / MRR 0.937 / nDCG@5 0.953.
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
- That hybrid will remain weaker after the parser/corpus fix — this is a `corpus-v1`
  result.

## Reproduce

```powershell
cd ai-service
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v2.jsonl
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v2.jsonl --keyword
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v2.jsonl --hybrid
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v2.jsonl --rerank
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v2.jsonl --rerank --candidate-k 20
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v2.jsonl --hybrid --rerank
uv run python scripts/check_eval_gate.py
uv run pytest tests/test_evaluation.py tests/test_keyword_hybrid.py -q
```

Expected: 50 questions; dense R@1 0.860 / R@5 1.000; dense+rerank depth 10 R@1 0.880 /
R@3 1.000 / R@5 1.000; gate passes; evaluation + keyword/hybrid tests pass.

## CI regression gate

`scripts/check_eval_gate.py` runs the five retrieval configurations and fails if any
metric drops below its floor. Floors sit slightly below the measured numbers to absorb
model/library noise, while a broken scope, chunker, fusion, or rerank stage fails.
`.github/workflows/ai-eval.yml` rebuilds `corpus.npz` from the committed PDFs, runs lint
and unit tests, then runs the gate.

## Next

- **Parser/corpus-v2:** fix the missing-space extraction, add a regression test, rebuild
  the index, then re-run this same `gold_v2`. Do not edit `corpus-v1` rows.
- **Day 9a follow-up:** revisit keyword/hybrid on `corpus-v2`; the current negative result
  is confounded by fused text.
- **Day 11:** swap `.npz` for pgvector + Postgres FTS; metrics and gold set do not change.
- Never edit a measured row; add a new one. Never silently relabel a gold question; bump
  the file and record why.
