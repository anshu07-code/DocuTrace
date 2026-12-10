# Cross-encoder reranking — Day 7

**Status:** measured 2026-12-10 · 30 gold questions · 5 documents · dense retrieval +
`cross-encoder/ms-marco-MiniLM-L-6-v2` on CPU.

Day 7 adds a second retrieval stage. Dense search is fast and good at finding the right
*document/section*; a cross-encoder reads the query and each candidate chunk **together**
and can reorder fine-grained distinctions. This page records what changed, what did not,
and what it costs.

## Pipeline

```text
query
  → dense top-N (N = rerank_candidate_k, scope-filtered inside the index)
  → cross-encoder scores each (query, chunk.text) pair
  → sort by score, stable tie-break by dense rank
  → top-k for the caller (k=5 in eval, k=4 in ask)
```

Important properties:

- **Authorization happens before reranking.** `RerankedIndex` asks the base index for a
  scoped candidate pool. The reranker never receives a chunk outside `AccessScope`; there is
  no filter-after-retrieval path.
- **Reranking cannot add evidence.** It only reorders the candidate pool. Recall is capped
  by dense candidate recall, so the candidate depth is a real config knob.
- **Scores are raw model logits**, not cosine similarities. They are useful for ordering,
  not for comparing across models or runs.
- An empty/deny-all candidate pool short-circuits: the cross-encoder is not called.
- Ties keep the incoming dense order, so runs are deterministic.

## Configuration

| Setting | Value |
|---|---|
| Model | `cross-encoder/ms-marco-MiniLM-L-6-v2` |
| Candidate depth | `rerank_candidate_k` = 20 (CLI `--candidate-k`) |
| Batch size | `rerank_batch_size` = 16 |
| Max sequence length | `rerank_max_length` = 512 |
| Device | CPU |
| Returned top-k | caller (`eval` 5, `ask` 4) |
| Config hash | dense/index config `f2c166b7505d` + rerank params above |

The Day 6 config hash covers the frozen dense/index configuration. Rerank parameters are
recorded explicitly in each experiment row because the runner does not yet emit a single
composite retrieval-config hash. That is a deliberate, visible gap — not a silent change.

## Command

```powershell
cd ai-service
uv run python -m app.cli eval `
  --index data/index/corpus.npz `
  --gold data/eval/gold_v1.jsonl `
  --rerank
```

`search` and `ask` accept the same flags:

```powershell
uv run python -m app.cli search "team lunch" `
  --index data/index/corpus.npz --rerank --candidate-k 10
uv run python -m app.cli ask "How many encoder layers?" `
  --index data/index/corpus.npz --rerank
```

## Results

**Overall (n = 30, k = 5)**

| Run | Recall@1 | Recall@3 | Recall@5 | MRR | nDCG@5 | p50 ms |
|---|---:|---:|---:|---:|---:|---:|
| dense `baseline_v0` | 0.900 | 0.967 | 1.000 | 0.942 | 0.956 | 26 |
| dense + rerank, depth 20 | **0.900** | **1.000** | **1.000** | **0.950** | **0.963** | 1300 |
| dense + rerank, depth 10 | **0.900** | **1.000** | **1.000** | **0.950** | **0.963** | 725 |

The headline is not a higher R@1; it is **100% R@3** and a better nDCG. The reranker moved
useful evidence upward even when the first result stayed wrong.

**Per document (depth 20)**

| Document | n | R@1 | R@3 | R@5 | MRR | nDCG@5 |
|---|---:|---:|---:|---:|---:|---:|
| `it_acceptable_use_strathclyde` | 6 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `staff_handbook_borders` | 7 | 1.000 | 1.000 | 1.000 | 1.000 | 1.000 |
| `travel_expenses_bristol` | 8 | 0.875 | 1.000 | 1.000 | 0.938 | 0.954 |
| `nist_ai_risk_management_framework` | 5 | 0.800 | 1.000 | 1.000 | 0.900 | 0.926 |
| `attention_is_all_you_need` | 4 | 0.750 | 1.000 | 1.000 | 0.875 | 0.908 |

Only Bristol changed at the document level: R@3 0.875 → 1.000, MRR 0.906 → 0.938,
nDCG@5 0.929 → 0.954. Other document scores are unchanged. **Misses at k=5: 0/30.**

## Rank-1 analysis: fixed one, broke one

Baseline rank-1 misses: `bristol-05`, `nist-02`, `attention-01` (27/30 correct).
Reranked rank-1 misses: `bristol-05`, `nist-05`, `attention-01` (still 27/30 correct).

1. **`nist-02` — fixed (rank 2 → 1).** The reranker put the *risk* definition above the
   *AI-system* definition. This is the kind of fine distinction a cross-encoder is for.

2. **`nist-05` — regressed (rank 1 → 2).** Query: *"What are AI RMF profiles used for?"*
   - Top 1, logit 9.037: p39, cross-sectoral profiles
   - Correct, logit 6.551: p38, use-case profiles
   - The correct chunk is extracted as `AIRMFuse-caseprofilesareimplementations...` (words
     joined without spaces). BGE still found it; the cross-encoder could not reliably parse
     it. NIST R@1 stayed 0.800 only because one miss replaced another.

3. **`bristol-05` — improved but still rank 2 (was rank 4).** Query: *"Can a monthly or
   quarterly team lunch be claimed as an expense?"*
   - Top 1, logit 0.242: Borders p22, *Subsistence Allowance* (generic expenses chunk)
   - Correct, logit −3.181: Bristol p22, *5. Social events* (says a team lunch does **not**
     qualify)
   - The reranker still prefers the generic "subsistence/expenses" language, but the correct
     chunk is now in the top 3. This is a policy distinction, not a vocabulary gap; a
     keyword/hybrid signal on "team lunch" is the next thing to test.

4. **`attention-01` — still rank 2.** Query: *"How many identical layers are in the encoder
   and decoder stacks?"*
   - Top 1, logit 5.040: *3.3 Position-wise Feed-Forward Networks*
   - Correct, logit 4.547: *3.1 Encoder and Decoder Stacks*
   - The correct text is `TheencoderiscomposedofastackofN=6identicallayers...`; missing
     spaces weaken the pair for the cross-encoder too.

Net: reranking improves the *worst-case position* of the right evidence (R@3 100%), but the
30-question set is too small and too extraction-noisy to claim a top-1 win.

## Latency

Warm, same process, 30 queries, CPU, batch 16, after model load:

| Stage | Candidate depth | p50 | p95 |
|---|---:|---:|---:|
| dense only | — | 26 ms | 42 ms |
| dense + rerank | 10 | 725 ms | 814 ms |
| dense + rerank | 20 | 1300 ms | 1404 ms |

Reranking is roughly 25–50× the dense stage. Depth 10 and depth 20 produced identical
retrieval metrics on this gold set, because every correct chunk is already in the dense
top 5. The default stays at 20 for safety as the gold set grows; `--candidate-k 10` is the
free-tier latency option. Do not tune this on 30 questions alone.

## What this proves — and what it does not

**Proves**

- Dense candidates → cross-encoder → top-k works end-to-end with scope enforcement before
  reranking.
- The correct page is in the top 3 for all 30 questions; nDCG@5 improves from 0.956 to 0.963.
- The reranker is deterministic and offline; no Gemini call is involved in the eval.
- The latency cost is measured, not guessed.

**Does not prove**

- Production quality: 30 questions written from the chunks; 5 documents.
- Answer correctness or citation faithfulness (`ask --rerank` is wired but not scored).
- That MS MARCO MiniLM is the best model for policy text; changing the model needs a dated
  decision record and a new experiment row.
- That depth 10 is safe for a larger corpus; it merely ties on v1.

## Known data-quality issue

PDF extraction joins words on some NIST and Attention pages
(`Theencoderiscomposedof...`, `AIRMFuse-caseprofiles...`). This hurt the reranker more than
BGE, which can still match subword patterns. Fixing extraction is an ingestion task; gold
labels must not be relabeled to hide it.

## Reproduce

```powershell
cd ai-service
uv run python -m app.cli eval --index data/index/corpus.npz `
  --gold data/eval/gold_v1.jsonl --rerank
uv run python -m app.cli eval --index data/index/corpus.npz `
  --gold data/eval/gold_v1.jsonl --rerank --candidate-k 10
uv run pytest tests/test_reranking.py -q
```

Expected: 30 questions, R@1 0.900 / R@3 1.000 / R@5 1.000, 15 reranking tests passing.

## Next

- **Day 9a:** expand the gold set to 50; re-measure dense vs rerank; add keyword/hybrid rows.
- **Day 11:** replace `.npz` with pgvector + Postgres FTS + RRF; rerank after RRF over a
  larger candidate pool (spec target 40 → 8).
- Fix missing-space extraction before keyword/BM25; re-run and add a new row.
- Keep `baseline_v0` and this row forever; never edit a measured row.
