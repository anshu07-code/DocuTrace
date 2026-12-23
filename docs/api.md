# AI Service HTTP API

Internal service contract for the Express backend. The browser never calls this
service directly. The backend computes `AccessScope` and is the only authorization
authority; the AI service enforces the scope it receives and never widens it.

Run locally:

```powershell
cd ai-service
uv run uvicorn app.main:app --reload --port 8000
```

All `/v1/*` routes require `X-AI-Service-Token` when `AI_SERVICE_TOKEN` is set. In
production an unset token is a startup/request error, not an open endpoint. Health
checks do not require the token.

## Health

| Method | Path | Purpose |
|---|---|---|
| GET | `/health/live` | Process is alive |
| GET | `/health/ready` | Index is built; Postgres `SELECT 1` succeeds |

## `POST /v1/search`

Runs the configured retrieval index (production: Postgres `dense-rerank`, dense
top 10 + cross-encoder) and returns chunks. Useful for debugging and for the document evidence panel.

```json
{
  "question": "What does the policy say about remote work?",
  "scope": {
    "tenant_id": "org_123",
    "user_id": "user_456",
    "document_ids": ["doc_1", "doc_2"],
    "allow_all": false
  },
  "top_k": 5
}
```

Response:

```json
{
  "hits": [
    {
      "chunk_id": "c_1",
      "document_id": "doc_1",
      "ordinal": 12,
      "text": "Remote work is allowed with manager approval.",
      "token_count": 7,
      "page_start": 4,
      "page_end": 4,
      "heading_path": ["Remote work"],
      "block_ids": ["b_1"],
      "score": 8.42,
      "rank": 1
    }
  ]
}
```

`allow_all` is for local development only. In production, the backend sends the
explicit document IDs the user may read. Empty `document_ids` with
`allow_all=false` means deny-all and must return no hits.

## `POST /v1/answer`

Runs the LangGraph answer path: retrieve, check evidence sufficiency, then either
generate or abstain. Citations are mapped from the retrieved evidence after
generation; the model never receives document/page metadata.

Request: same shape as `/v1/search`, usually with `top_k: 4` or `5`.

Response:

```json
{
  "answer": "Remote work is allowed with manager approval [1].",
  "citations": [
    {
      "document_id": "doc_1",
      "document_version_id": null,
      "document_title": null,
      "chunk_id": "c_1",
      "page_start": 4,
      "page_end": 4,
      "quote": "Remote work is allowed with manager approval.",
      "heading_path": ["Remote work"]
    }
  ],
  "abstained": false,
  "generator_model": "gemini-2.0-flash"
}
```

`abstained=true` means no evidence was retrieved or the model emitted the exact
abstention sentence. In that case `citations` is empty.

## `POST /v1/answer/stream`

Same request as `/v1/answer`; response is `text/event-stream`. Use `fetch` with a
streaming body reader (not `EventSource`, because this is a POST with a JSON body).

Events, in order:

```text
event: token
data: {"text":"Remote work is "}

event: token
data: {"text":"allowed with manager approval [1]."}

event: done
data: {"answer":"Remote work is allowed with manager approval [1].","citations":[...],"abstained":false,"generator_model":"gemini-2.0-flash"}
```

- `token` deltas are display text. Concatenate them in order.
- `done` is the authoritative final message; store its `answer`, `citations`, and
  `abstained` on the assistant message only after this event.
- `error` means generation failed mid-stream. The backend should mark the message
  failed and allow retry. Do not persist partial token text as a completed answer.

If no evidence is retrieved, the stream returns the abstention sentence as one
`token` event followed by `done` with `abstained=true`; no Gemini request is made.

## Error handling

| Status | Meaning |
|---:|---|
| 401 | Missing/invalid `X-AI-Service-Token` |
| 422 | Invalid body, blank question, or invalid `top_k` |
| 503 | Token not configured in production, index not ready, or Postgres unavailable |

Streaming failures are HTTP 200 with an SSE `error` event because headers have already
been sent. The backend must inspect the SSE events, not only the HTTP status.
