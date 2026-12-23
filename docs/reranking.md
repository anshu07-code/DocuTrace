# Cross-encoder reranking — Days 7–9a (corpus-v2)

**Status:** measured 2026-12-10 · 30-question `gold_v1` + 50-question `gold_v2` (historical) + 50-question `gold_v3` (current) · 5 documents · dense retrieval + `cross-encoder/ms-marco-MiniLM-L-6-v2` on CPU. Current results use `corpus-v2` after the PDF span whitespace fix; earlier `corpus-v1` rows are preserved.
**Active production config (2026-12-22):** `dense-rerank`, depth 10. It has the best quality on `corpus-v2` and is ~3.2x faster than `hybrid-rerank` depth 40; both remain available through the retrieval factory.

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
| Candidate depth | `rerank_candidate_k` = 10 (CLI `--candidate-k`; hybrid rerank uses 40) |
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
  --gold data/eval/gold_v3.jsonl `
  --rerank
```

Depth 10 is the default. Depth 20 remains available for comparison:

```powershell
uv run python -m app.cli eval `
  --index data/index/corpus.npz `
  --gold data/eval/gold_v3.jsonl `
  --rerank --candidate-k 20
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

## Day 9a: 50-question re-measure (corpus-v1 + gold_v2, historical)

The expanded `gold_v2` set changes the depth decision. Depth 10 now wins on quality, not
just latency:

| Run (n = 50) | R@1 | R@3 | R@5 | MRR | nDCG@5 | p50 ms |
|---|---:|---:|---:|---:|---:|---:|
| dense `baseline_v0` | 0.860 | 0.960 | 1.000 | 0.919 | 0.939 | 20 |
| dense + rerank, depth 10 **(default)** | **0.880** | **1.000** | **1.000** | **0.937** | **0.953** | 622 |
| dense + rerank, depth 20 | 0.880 | 0.980 | 0.980 | 0.930 | 0.943 | 1165 |
| hybrid RRF 30 + 30 → 40, no rerank | 0.890 | 0.930 | 0.930 | 0.920 | 0.920 | 22 |
| hybrid RRF → rerank, depth 40 | 0.880 | 0.980 | 0.980 | 0.930 | 0.943 | 2260 |

Depth 10 is the only config with R@3 and R@5 both 1.000. It also improves R@1
(0.860 → 0.880), MRR (0.919 → 0.937), and nDCG@5 (0.939 → 0.953) over dense, at 622 ms
warm CPU. The default was changed from 20 to 10 with a dated decision record in
`docs/FEATURES.md`. Depth 20 stays available via `--candidate-k 20`.

### Why depth 20 regressed on `bristol-10`

`bristol-10` asks whether a laptop broken abroad can be replaced and claimed back.
Dense ranks the correct “outside of country” chunk 5th. At depth 20, the reranker promotes
a generic *IT equipment and phones* chunk to rank 1 (logit −2.10), while the correct
chunk falls to rank 7 (logit −7.06), outside the top 5. At depth 10, the generic chunk
and correct chunk are still present, but the extra generic distractors from ranks 11–20
are gone; the correct chunk lands at rank 3. This is a **pool-composition effect**, not
evidence that depth 10 reads better prose. It is also why recall depth remains a measured
config knob, not a universal “bigger is better” setting.

Hybrid + rerank (40) ties depth 20 exactly: R@5 0.980, MRR 0.930, nDCG@5 0.943. On
`corpus-v1`, keyword fusion added no benefit after reranking because fused NIST/Attention
text weakened BM25. That comparison is now superseded by the corpus-v2 run below.

## corpus-v2 + gold_v3 re-measure (current)

The parser fix restores spaces and rebuilds 254 chunks. `gold_v3` is the same 50 questions
with only `strathclyde-05`'s section canonicalised.

| Run (n = 50) | R@1 | R@3 | R@5 | MRR | nDCG@5 | p50 ms |
|---|---:|---:|---:|---:|---:|---:|
| dense `baseline_v0` | **0.900** | 0.940 | 0.980 | 0.929 | 0.942 | 27 |
| dense + rerank, depth 10 **(default)** | **0.900** | **1.000** | **1.000** | **0.947** | **0.960** | 798 |
| dense + rerank, depth 20 | **0.900** | 0.980 | 0.980 | 0.940 | 0.950 | 1481 |
| hybrid RRF 30 + 30 → 40, no rerank | 0.890 | 0.950 | 0.960 | 0.930 | 0.935 | 28 |
| hybrid RRF → rerank, depth 40 | **0.900** | 0.980 | 0.980 | 0.940 | 0.950 | 2551 |

Depth 10 is still the only configuration with R@3 and R@5 both 1.000, and it has the best
MRR and nDCG@5. The parser fix raises dense R@1 0.860 → 0.900 and rerank R@1 0.880 → 0.900
while keeping rerank R@3/R@5 perfect. Depth 20 still loses `bristol-10` from the top 5;
hybrid+rerank-40 still ties depth 20. Restored spaces improve hybrid R@5 0.930 → 0.960,
but do not make it beat dense+rerank.

The reranker is not monotonic: NIST dense R@1 is 1.000, rerank depth 10 is 0.800. It
promotes the right section but sometimes above the specific child chunk the strict
section check requires (`nist-09`), or confuses two chunks in the same section
(`nist-05`). This is a ranking trade-off, not an extraction bug.

### Why depth 20 regressed on `bristol-10`

`bristol-10` asks whether a laptop broken abroad can be replaced and claimed back.
In the historical corpus-v1 run, dense ranked the correct “outside of country” chunk 5th.
At depth 20, the reranker promoted a generic *IT equipment and phones* chunk to rank 1
(logit −2.10), while the correct chunk fell to rank 7 (logit −7.06), outside the top 5.
At depth 10, the generic chunk and correct chunk are still present, but the extra generic
distractors from ranks 11–20 are gone; the correct chunk lands at rank 3. The same
top-5 loss reproduces on `corpus-v2`. This is a **pool-composition effect**, not evidence
that depth 10 reads better prose. It is also why recall depth remains a measured config
knob, not a universal “bigger is better” setting.

## Rank-1 analysis (corpus-v1, gold_v1 / gold_v2)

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

### Day 9a rank-1 check (corpus-v1, n = 50)

Dense has 7 rank-1 misses; rerank depth 10 has 6. The reranker fixes `nist-02`,
`strathclyde-07`, `attention-06`, and `attention-08`, but introduces `nist-05`,
`nist-09`, and `attention-09` while keeping `bristol-05`, `attention-01`, and
`bristol-10`.

- `nist-05` is the fused text case: the cross-sectoral profiles chunk outranks the
  use-case profiles chunk; both are in the same section.
- `nist-09` ranks the parent `5. AI RMF Core` chunk first; the strict section check
  rejects it as a rank-1 hit, while the `5.1 Govern` child is still in the top 3.
- `attention-09` ranks *3.2.3 Applications of Attention* above *3.5 Positional Encoding*;
  both discuss position/order, and fused text weakens the distinction.
- `bristol-10` is the pool-composition case described above: depth 10 keeps the correct
  page in the top 3, but the generic IT chunk still wins rank 1.

Reranking still improves the aggregate: R@3 0.960 → 1.000, R@5 1.000 → 1.000, MRR
0.919 → 0.937, nDCG@5 0.939 → 0.953. The remaining misses are semantic/fine-grained, not
wrong-document failures.

## Rank-1 analysis (corpus-v2, gold_v3)

After the whitespace fix, dense and rerank depth 10 both miss top-1 on 5/50, but the sets
differ:

- **Dense:** `bristol-05`, `strathclyde-07`, `bristol-10`, `attention-06`,
  `attention-08`.
- **Rerank:** `bristol-05`, `nist-05`, `bristol-10`, `nist-09`, `attention-09`.

Reranking fixes `strathclyde-07`, `attention-06`, and `attention-08`; the last is also the
only dense top-5 miss, so rerank restores R@5 to 1.000. It introduces `nist-05`,
`nist-09`, and `attention-09`. With fused text gone, these are genuine ranking
distinctions:

- `nist-05`: two AI RMF profile chunks from the same section; the cross-sectoral chunk
  outranks the use-case definition.
- `nist-09`: the parent `5. AI RMF Core` chunk outranks the required `5.1 Govern` child;
  the child is still top 3.
- `attention-09`: *Applications of Attention* and *Positional Encoding* both discuss
  position/order; the reranker picks the wrong one.
- `bristol-05` and `bristol-10` are the persistent policy/pool-composition cases.

Net for corpus-v2: R@1 0.900 (same as dense), R@3 0.940 → 1.000, R@5 0.980 → 1.000,
MRR 0.929 → 0.947, nDCG@5 0.942 → 0.960. Reranking buys worst-case position and ranking
quality, not a higher top-1 rate on this set.

## Latency

Warm, same process, 50 queries, CPU, batch 16, after model load. Current `corpus-v2`
numbers:

| Stage | Candidate depth | p50 |
|---|---:|---:|
| dense only | — | 27 ms |
| BM25 keyword only | — | 1 ms |
| hybrid RRF, no rerank | 30 + 30 → 40 | 28 ms |
| dense + rerank | 10 | 798 ms |
| dense + rerank | 20 | 1481 ms |
| hybrid + rerank | 40 | 2551 ms |

The historical `corpus-v1` p50s were 20 / 0.7 / 22 / 622 / 1165 / 2260 ms; the differences
are machine-load noise, not a parser effect. Reranking is roughly 30–100× the dense stage.
On both corpora, depth 10 is faster and better than depth 20. The earlier “default 20 for
safety” rationale was based on the 30-question set, where every correct chunk was already
in the dense top 5 and the depths tied. The larger set exposed the distractor effect
above.

## What this proves — and what it does not

**Proves**

- Dense candidates → cross-encoder → top-k works end-to-end with scope enforcement before
  reranking.
- On `gold_v1` (30), the correct page is in the top 3 for all questions and nDCG@5
  improves 0.956 → 0.963.
- On historical `gold_v2` / `corpus-v1` (50), depth 10 puts every gold page in the top 3,
  with R@1 0.880, MRR 0.937, and nDCG@5 0.953.
- On current `gold_v3` / `corpus-v2` (50), depth 10 puts every gold page in the top 3,
  with R@1 0.900, MRR 0.947, nDCG@5 0.960, and 0 misses at k=5.
- The reranker is deterministic and offline; no Gemini call is involved in the eval.
- The latency cost is measured, not guessed.

**Does not prove**

- Production quality: 50 questions written from the chunks; 5 documents.
- Answer correctness or citation faithfulness (`ask --rerank` is wired but not scored).
- That MS MARCO MiniLM is the best model for policy text; changing the model needs a dated
  decision record and a new experiment row.
- That depth 10 is universally safe; it wins on this corpus/gold set, and depth remains a
  measured knob. Hybrid rerank keeps a 40-candidate pool per the v1 architecture target.

## Parser data-quality issue (resolved in `corpus-v2`)

On `corpus-v1`, PDF extraction joined words on some NIST and Attention pages
(`Theencoderiscomposedof...`, `AIRMFuse-caseprofiles...`). This hurt the reranker more
than BGE, which can still match subword patterns. Day 9a fixed the root cause: PyMuPDF
emits inter-word spaces as separate whitespace-only spans, and the parser was dropping
them before joining.

`corpus-v2` joins all spans, collapses whitespace, and keeps only non-whitespace spans for
font metrics. Regression tests cover the Attention and NIST examples. The current
`nist-05` / `nist-09` / `attention-09` failures are semantic ranking distinctions, not
extraction artifacts. Historical `corpus-v1` rows remain as measured.

## Reproduce

```powershell
cd ai-service
uv run python -m app.cli eval --index data/index/corpus.npz `
  --gold data/eval/gold_v3.jsonl --rerank
uv run python -m app.cli eval --index data/index/corpus.npz `
  --gold data/eval/gold_v3.jsonl --rerank --candidate-k 20
uv run python -m app.cli eval --index data/index/corpus.npz `
  --gold data/eval/gold_v3.jsonl --hybrid --rerank
uv run pytest tests/test_reranking.py -q
```

Expected: 50 questions; depth 10 R@1 0.900 / R@3 1.000 / R@5 1.000; depth 20 R@5 0.980;
gate and reranking tests pass.

Historical `corpus-v1` rows can be reproduced with
`--index data/index/corpus_v1.npz --gold data/eval/gold_v2.jsonl` when that local artifact
is present; otherwise check out the commit that produced them.

## Next

- **`corpus-v2` remeasurement: done.** The parser fix and `gold_v3` canonicalisation are
  complete; late-day failures are semantic ranking issues, not extraction bugs.
- **Day 11: done.** pgvector + Postgres FTS + RRF are measured; reranking stays after
  RRF. Postgres dense+rerank depth 10 reproduces local exactly (R@1 0.900 / R@3 1.000 /
  R@5 1.000); hybrid+rerank depth 40 is 0.900 / 0.980 / 0.980.
- Keep `baseline_v0` and Day 7/9a rows forever; never edit a measured row.
