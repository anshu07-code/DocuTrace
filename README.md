# DocuTrace

A secure, multi-tenant knowledge platform: organizations upload documents, control access,
and ask questions in natural language. Answers are grounded in retrieved passages and carry
page-level citations back to the exact document version.

Not a chatbot with uploads attached — a knowledge system with a retrieval engine inside.

## Status

**Stage 2 — retrieval.** Parsing, preprocessing, chunking, embeddings, dense/keyword/hybrid
retrieval, reranking, and a CI retrieval gate. The frozen v1 scope is in
[`docs/FEATURES.md`](docs/FEATURES.md).

## Architecture

```
Next.js  ──REST / SSE──▶  Express  (auth, RBAC, tenancy, API)
                              │
                              ├──▶ PostgreSQL + pgvector   (metadata, chunks, vectors)
                              ├──▶ Redis + BullMQ          (jobs, cache, rate limits)
                              │
                              └──internal──▶ FastAPI  (parse → chunk → embed → retrieve → rerank → generate)
                                                  │
                                                  └──▶ Supabase Storage (original files)
```

The Express backend is the only authority on identity and permissions. The AI service receives an
explicit `AccessScope` and never decides what a user may see.

## Repository layout

```
frontend/         Next.js + Tailwind (built last)
backend/          Express + TypeScript + Prisma
ai-service/       FastAPI + parsers + chunking + retrieval + generation
infrastructure/   docker, deployment
docs/             FEATURES.md, experiments.md, architecture notes
scripts/          dev utilities
```

## AI service quickstart

```powershell
cd ai-service
uv sync
uv run python -m app.cli --help
uv run python -m app.cli eval --gold data/eval/gold_v3.jsonl --rerank
uv run python scripts/check_eval_gate.py
```

## Build order

AI core (retrieval quality is the risk) → backend (auth, tenancy, documents) → pgvector + hybrid
retrieval → LangGraph → BullMQ → frontend → security hardening and evaluation.

## Docs

- [`docs/FEATURES.md`](docs/FEATURES.md) — modules, acceptance criteria, decision record
- [`docs/backend-setup-notes.md`](docs/backend-setup-notes.md) — living backend setup notes (Hinglish, setup → deployment)
- [`docs/evaluation.md`](docs/evaluation.md) — gold sets, metrics, dense/keyword/hybrid results, gate
- [`docs/reranking.md`](docs/reranking.md) — cross-encoder method, depth decision, latency
- [`docs/experiments.md`](docs/experiments.md) — every measured result
