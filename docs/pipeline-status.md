# AI Pipeline Status

Live progress map for the AI service. Status is checked at the end of each
working day; this file moves with the code, so it always matches `main`.

## TL;DR

- **Indexing: NOT done yet.** Indexing = chunk → embed → store vectors. We
  have completed the two stages *before* it (parse + normalize). Chunking is
  the next step (Day 3), then embedding + hybrid index (Day 4).
- Four stages of the RAG contract: **Indexing → Retrieval → Augmentation →
  Generation.** LangGraph (Day 12+) will only orchestrate stages that already
  exist as plain functions.

## Flowchart

```mermaid
flowchart LR
  subgraph INDEXING["1 · INDEXING"]
    SRC["PDF / DOCX"]
    P["Parse<br/><i>pdf.py · docx.py</i><br/>lines → blocks → kinds"]
    N["Normalize<br/><i>NFKC · quote folding</i><br/>drop empty blocks"]
    C["Chunk<br/><i>Day 3 · fixed / recursive / structure</i>"]
    E["Embed<br/><i>Day 4 · bge-small-en-v1.5</i><br/>BGE query prefix on queries"]
    IDX[("pgvector + FTS index<br/><i>Day 11</i>")]
    SRC --> P --> N --> C --> E --> IDX
  end

  subgraph RETRIEVAL["2 · RETRIEVAL"]
    Q["User question"]
    SEARCH["Hybrid search<br/><i>vector + FTS + RRF</i>"]
    RANK["Rerank<br/><i>Day 7</i>"]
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
  class SRC,P,N done;
  class C wip;
  class E,IDX,SEARCH,RANK,CTX,LLM,ANS,Q todo;
```

## Status by stage

| Stage | Step | Status | Where |
|---|---|---|---|
| 1 · Indexing | Parse PDF | ✅ done (Day 1) | `app/parsers/pdf.py` |
| 1 · Indexing | Parse DOCX + format dispatch | ✅ done (Day 2) | `app/parsers/docx.py`, `app/parsers/__init__.py` |
| 1 · Indexing | Normalize (NFKC, quotes, drops) | ✅ done (Day 2) | `app/preprocessing/text.py` |
| 1 · Indexing | Chunk (fixed/recursive/structure-aware) | ⏳ next (Day 3) | `app/chunking/` |
| 1 · Indexing | Embed + build index | 🔜 Day 4 | `app/embeddings/` |
| 1 · Indexing | pgvector + Postgres FTS + RRF | 🔜 Day 11 | backend |
| 2 · Retrieval | Hybrid search → rerank | 🔜 Day 4–7 | `app/retrieval/`, `app/reranking/` |
| 3 · Augmentation | Context assembly | 🔜 Day 12 | `app/retrieval/` |
| 4 · Generation | LLM + grounded answers + citations | 🔜 Day 12 | `app/generation/` |
| — | Orchestration | 🔜 Day 12 | `app/graphs/` LangGraph |

## What finished work produces

For every corpus file we can already emit a `ParsedDocument` (frozen Pydantic
contract): page numbers are 1-based, blocks are typed (`title`, `heading`,
`paragraph`, `list`, `table`, `header`, `footer`), headers/footers/TOC are
excluded, and the text is Unicode-clean. That is the exact input the Day 3
chunker will consume — crawled and verified, nothing is mocked.
