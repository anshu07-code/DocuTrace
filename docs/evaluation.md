# Retrieval evaluation — baseline_v0 (Day 6)

**Status:** measured 2026-12-10 · 30 gold questions · 5 documents · dense retrieval only.

DocuTrace is judged by whether the **right page** is retrieved, not by how fluent the
answer sounds. Day 6 freezes the first measurable baseline so every later change
(hybrid, rerank, chunking, MMR, query rewrite) is compared against numbers instead of
intuition. `baseline_v0` is kept forever.

## Corpus and index

| Item | Value |
|---|---|
| Documents | 5 public PDFs, 167 pages |
| Chunks | 264 structure chunks (400 target / 480 max / 80 overlap) |
| Embeddings | `BAAI/bge-small-en-v1.5`, 384-d, L2-normalized |
| Query prefix | BGE retrieval prefix on queries only |
| Index | `ai-service/data/index/corpus.npz` (gitignored, reproducible) |
| Search | exact cosine, scope-filtered before ranking |

```powershell
cd ai-service
uv run python -m app.cli index data/raw/attention_is_all_you_need.pdf `
  data/raw/it_acceptable_use_strathclyde.pdf `
  data/raw/nist_ai_risk_management_framework.pdf `
  data/raw/staff_handbook_borders.pdf `
  data/raw/travel_expenses_bristol.pdf --out data/index/corpus.npz
```

## Gold set v1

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

**Bias warning:** questions were written from the chunks, so lexical overlap is high.
Treat this as an optimistic baseline, not an estimate of production quality. The final
target is 50–100 questions (Day 9a expands v1 to 50).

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
- **nDCG@k** = `DCG@k / IDCG@k` with binary gain (1 per gold page first covered).

For one gold page: a rank-3 hit gives Recall@1 = 0, Recall@3 = 1, MRR = 1/3,
nDCG@3 = 1/log2(4) = 0.5.

## Baseline config

| Setting | Value |
|---|---|
| Retrieval | dense only, exact cosine |
| Chunking | `structure` |
| Query expansion / rewrite | none |
| Keyword / hybrid / RRF | none |
| Rerank / MMR | none |
| Scope | `allow_all` (eval only; gold document is used for relevance, not filtering) |
| Config hash | `f2c166b7505d` |
| Corpus version | `corpus-v1` (5 docs, 167 pages, 264 chunks) |
| Code | HEAD `fb6b272` (Day 5) + uncommitted Day 6 files at run time |

## Results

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

## Rank-1 misses (3/30)

1. **`bristol-05` — team lunch** (correct evidence at rank 4)
   - Top 1: `staff_handbook_borders` p22, *Subsistence Allowance* (0.7050)
   - Top 2: `travel_expenses_bristol` p23, *7. Food/meals expenditure* (0.7015)
   - Correct: `travel_expenses_bristol` p22, *5. Social events* (rank 4)
   - Cause: "lunch", "meal", "subsistence", and "expenses" collapse into one dense
     neighbourhood; the policy distinction (annual event vs individual subsistence) is
     not represented by the query alone. Hybrid keyword matching will not fully fix this;
     a cross-encoder reranker should. Day 7 moved it to rank 2, but not rank 1 — see
     `docs/reranking.md`.

2. **`nist-02` — definition of risk** (correct evidence at rank 2)
   - Top 1: Executive Summary, definition of an *AI system* (0.8492)
   - Correct: *1.1 Understanding and Addressing Risks...* (0.8372)
   - Cause: both passages define something and share "AI RMF"; the margin is only 0.012.

3. **`attention-01` — number of layers** (correct evidence at rank 2)
   - Top 1: *3.3 Position-wise Feed-Forward Networks* (0.8029)
   - Correct: *3.1 Encoder and Decoder Stacks* (0.7940)
   - Cause: every architecture section mentions "encoder", "decoder", and "layers"; the
     extracted text also has missing spaces (`Theencoderiscomposedof...`), which weakens
     lexical signals. The correct chunk is still found at rank 2.

Common pattern: dense retrieval is strong on document/section routing but weak on
fine-grained distinctions inside a document. That is exactly the gap reranking targets.

## What this proves — and what it does not

**Proves**

- The parse → structure chunk → embed → scope-filtered dense retrieval path works on a
  mixed real-world corpus.
- The right page is in the top 5 for all 30 questions; top-1 is correct for 27.
- The evaluation harness is deterministic, offline, and fast (no Gemini calls).

**Does not prove**

- Production quality: 30 questions, 5 documents, authored against the chunks.
- Answer correctness or citation faithfulness (Day 5 tests cover the contract, not factuality).
- Permission isolation under real tenants (unit tests cover `AccessScope`, not the backend).
- Latency (not measured yet; the experiments table leaves `p50 ms` empty).

## Known data-quality issue

Attention and NIST pages contain words joined without spaces after PDF extraction
(`Theencoderiscomposedof...`). BGE still retrieves the right section, but this will hurt
keyword/BM25 and quote display. Fixing text extraction is an ingestion task, not an eval
task; do not "fix" the gold set to hide it.

## Reproduce

```powershell
cd ai-service
uv run python -m app.cli eval --index data/index/corpus.npz --gold data/eval/gold_v1.jsonl
uv run pytest tests/test_evaluation.py -q
```

Expected: 30 questions, overall R@1 0.900 / R@5 1.000, 21 eval tests passing.

## Next

- **Day 7 (done):** dense + cross-encoder rerank, same gold set. Result: R@3 1.000,
  MRR 0.950, R@1 unchanged at 0.900. See `docs/reranking.md`; rows added to
  `experiments.md`.
- **Day 9a:** expand to 50 questions; add keyword/hybrid rows and the CI regression gate.
- **Day 11:** swap `.npz` for pgvector + Postgres FTS; the metrics and gold set do not change.
- Never edit a measured row; add a new one. Never silently relabel a gold question; bump
  the file to `gold_v2.jsonl` and record why.
