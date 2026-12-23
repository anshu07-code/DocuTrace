# AI Pipeline Status

Live progress map for the AI service. Status is checked at the end of each
working day; this file moves with the code, so it always matches `main`.

## TL;DR

- **Indexing: local + Postgres baseline done (Days 3–5, 11).** Parse → normalize →
  structure chunk → BGE embed → local `.npz` index, plus the same 254 chunks seeded into
  PostgreSQL 16.16 + pgvector 1.0.0.
- **Retrieval: dense, keyword, hybrid, and rerank measured (Days 6–11).** 30-question
  baseline: dense R@1 0.900. Expanded 50-question `corpus-v2` set: dense R@1 0.900 /
  R@5 0.980; dense+rerank depth 10 R@1 0.900 / R@3 1.000 / R@5 1.000. Local BM25 + RRF
  and Postgres FTS + RRF are implemented; Postgres dense and dense+rerank reproduce local
  exactly (Day 11).
- Four stages of the RAG contract: **Indexing → Retrieval → Augmentation →
  Generation.** LangGraph orchestrates the production answer path (Day 12), and the
  internal FastAPI service exposes search, answer, and SSE streaming (Day 13).

## Flowchart

```mermaid
flowchart LR
  subgraph INDEXING["1 · INDEXING"]
    SRC["PDF / DOCX"]
    P["Parse<br/><i>pdf.py · docx.py</i><br/>lines → blocks → kinds"]
    N["Normalize<br/><i>NFKC · quote folding</i><br/>drop empty blocks"]
    C["Chunk<br/><i>Day 3 · fixed / recursive / structure</i>"]
    E["Embed<br/><i>Day 4 · bge-small-en-v1.5</i><br/>BGE query prefix on queries"]
    IDX[("local .npz + pgvector<br/><i>Day 4 / Day 11</i>")]
    SRC --> P --> N --> C --> E --> IDX
  end

  subgraph RETRIEVAL["2 · RETRIEVAL"]
    Q["User question"]
    SEARCH["Hybrid search<br/><i>vector + FTS + RRF</i>"]
    RANK["Cross-encoder<br/><i>Day 7</i>"]
    Q --> SEARCH --> RANK
  end

  subgraph AUG["3 · AUGMENTATION"]
    CTX["Context assembly<br/><i>numbered evidence blocks</i>"]
    RANK --> CTX
  end

  subgraph GEN["4 · GENERATION"]
    LLM["LLM · Gemini"]
    ANS["GroundedAnswer<br/>+ citations (immutable snapshots)"]
    CTX --> LLM --> ANS
  end

  IDX -.->|"embeddings + FTS"| SEARCH :::searchEdge

  classDef done fill:#e2f4e2,stroke:#2e7d32,color:#1b3d1b;
  classDef wip fill:#fff3cd,stroke:#b58900,color:#4a3b00;
  classDef todo fill:#fdecea,stroke:#c62828,color:#4a0f0f;
  class SRC,P,N,C,E,IDX,SEARCH done;
  class CTX,LLM,ANS wip;
  class RANK done;
  class Q todo;
```

## Status by stage

| Stage | Step | Status | Where |
|---|---|---|---|
| 1 · Indexing | Parse PDF | ✅ done (Day 1) | `app/parsers/pdf.py` |
| 1 · Indexing | Parse DOCX + format dispatch | ✅ done (Day 2) | `app/parsers/docx.py`, `app/parsers/__init__.py` |
| 1 · Indexing | Normalize (NFKC, quotes, drops) | ✅ done (Day 2) | `app/preprocessing/text.py` |
| 1 · Indexing | Chunk (fixed/recursive/structure-aware) | ✅ done (Day 3) | `app/chunking/` |
| 1 · Indexing | Embed + build local index | ✅ done (Day 4) | `app/embeddings/`, `app/retrieval/local_index.py` |
| 1 · Indexing | pgvector + Postgres FTS + RRF | ✅ done (Day 11) | `app/retrieval/postgres_index.py`, `infrastructure/db/migrations/` |
| 2 · Retrieval | Dense search + `AccessScope` | ✅ done (Day 4) | `app/retrieval/local_index.py` |
| 2 · Retrieval | Gold set + Recall/MRR/nDCG | ✅ done (Day 6; expanded Day 9a) | `app/evaluation/`, `data/eval/` |
| 2 · Retrieval | Cross-encoder rerank (dense candidates) | ✅ done (Day 7; re-measured Day 9a) | `app/reranking/` |
| 2 · Retrieval | Hybrid search + RRF | ✅ local BM25 + RRF (Day 9a); Postgres FTS + RRF (Day 11) | `app/retrieval/`, backend |
| 3 · Augmentation | Context assembly (numbered evidence) | ✅ baseline_v0 (Day 5) | `app/generation/prompt.py` |
| 4 · Generation | LLM + grounded answers + citations | ✅ baseline_v0 (Day 5) | `app/generation/` |
| — | Orchestration | ✅ done (Day 12) | `app/graphs/` LangGraph |
| — | Internal HTTP API + SSE | ✅ done (Day 13) | `app/api/`, `app/generation/streaming.py` |

## What finished work produces

For every corpus file the pipeline emits a `ParsedDocument` (frozen Pydantic
contract): page numbers are 1-based, blocks are typed (`title`, `heading`,
`paragraph`, `list`, `table`, `header`, `footer`), headers/footers/TOC are
excluded, and the text is Unicode-clean.

On top of that, the local baseline now produces deterministic structure chunks
(254 in `corpus-v2`) with page ranges and heading paths, a 384-d dense index, grounded
answers with page-level citations, a frozen 30-question dense baseline (R@1 0.900,
R@5 1.000), a 50-question expanded benchmark with the PDF whitespace fix, local BM25 +
RRF keyword/hybrid retrieval, and a cross-encoder rerank stage (depth 10: R@1 0.900,
R@3 1.000, R@5 1.000, p50 798 ms on CPU). The same chunks are seeded into PostgreSQL
16.16 + pgvector 1.0.0; dense and dense+rerank reproduce local exactly, while Postgres
FTS keyword/hybrid are measured separately (keyword R@1 0.750 / R@5 0.900). A CI gate
checks the local floors; the Postgres gate script and CPU latency benchmark are in place,
with the Postgres gate ready for a pgvector CI service. The production retrieval path
(`dense-rerank`, depth 10) has a local p50 of ~1.0 s and p95 of ~1.1 s; it is both
faster and higher quality than `hybrid-rerank` (depth 40, ~3.2 s p50), while dense-only
is ~49 ms p50. The internal API exposes `/v1/search`, `/v1/answer`, and `/v1/answer/stream`
(SSE `token`/`done`/`error` events). See `docs/evaluation.md`, `docs/reranking.md`,
`docs/api.md`, and `docs/experiments.md`; nothing here is mocked.
