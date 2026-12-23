from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

import app.api.app as api_module
from app.api.app import create_app
from app.core.config import settings
from app.generation.generator import ABSTAIN_TEXT, GeneratedAnswer
from app.generation.prompt import PROMPT_VERSION
from app.ingestion import IngestionError, IngestResult
from app.retrieval.factory import ACTIVE_RETRIEVAL_CONFIG, active_retrieval_config_hash
from app.schemas import AccessScope, Citation, RetrievedChunk

SCOPE = AccessScope(tenant_id="org", user_id="user", allow_all=True)
SCOPE_JSON = SCOPE.model_dump(mode="json")


def _hit() -> RetrievedChunk:
    return RetrievedChunk(
        chunk_id="c1",
        document_id="d1",
        ordinal=0,
        text="Remote work is allowed with manager approval.",
        token_count=7,
        page_start=4,
        page_end=4,
        heading_path=("Remote work",),
        block_ids=("b1",),
        score=0.9,
        rank=1,
    )


class FakeIndex:
    def __init__(self, hits: list[RetrievedChunk]) -> None:
        self.hits = hits
        self.calls: list[tuple[str, AccessScope, int]] = []

    @property
    def size(self) -> int:
        return len(self.hits)

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        self.calls.append((query, scope, top_k))
        return self.hits[:top_k]


class FakeGenerator:
    def __init__(self, answer: GeneratedAnswer) -> None:
        self.answer_value = answer
        self.calls: list[tuple[str, list[RetrievedChunk]]] = []

    def answer(self, question: str, hits: list[RetrievedChunk]) -> GeneratedAnswer:
        self.calls.append((question, hits))
        return self.answer_value


class FakeStreamer:
    def __init__(self, chunks: list[str]) -> None:
        self.chunks = chunks
        self.calls: list[tuple[str, list[RetrievedChunk]]] = []

    def stream_answer(self, question: str, hits: list[RetrievedChunk]):
        self.calls.append((question, hits))
        yield from self.chunks


class FakeUsageStreamer(FakeStreamer):
    def stream_answer_with_usage(self, question: str, hits: list[RetrievedChunk]):
        self.calls.append((question, hits))
        for chunk in self.chunks:
            yield chunk, None
        yield "", (20, 5, 25)


class FakeRewriter:
    def __init__(self, rewritten: str = "What is the second policy?") -> None:
        self.rewritten = rewritten
        self.calls: list[tuple[str, list[tuple[str, str]]]] = []

    def rewrite(self, question: str, history: list[tuple[str, str]]) -> str:
        self.calls.append((question, history))
        return self.rewritten


def _client(
    *,
    index: FakeIndex,
    streamer: FakeStreamer | None = None,
    generator: FakeGenerator | None = None,
    rewriter: FakeRewriter | None = None,
) -> TestClient:
    active_streamer = streamer or FakeStreamer([])
    active_rewriter = rewriter or FakeRewriter()
    app = create_app(
        index=index,
        streamer=active_streamer,
        generator=generator,
        rewriter=active_rewriter,
    )
    # TestClient does not run lifespan unless used as a context manager. The
    # endpoints only read these attributes, so wiring them directly keeps
    # the API tests independent of Postgres/Gemini startup.
    app.state.index = index
    app.state.streamer = active_streamer
    app.state.generator = generator
    app.state.rewriter = active_rewriter
    app.state.pool = None
    return TestClient(app)


def _parse_sse(body: str) -> list[tuple[str, dict[str, object]]]:
    events: list[tuple[str, dict[str, object]]] = []
    for block in body.strip().split("\n\n"):
        if not block.strip():
            continue
        lines = block.splitlines()
        event = next(line.removeprefix("event: ") for line in lines if line.startswith("event: "))
        data = next(line.removeprefix("data: ") for line in lines if line.startswith("data: "))
        events.append((event, json.loads(data)))
    return events


def test_search_passes_scope_and_returns_hits() -> None:
    index = FakeIndex([_hit()])
    client = _client(index=index)

    response = client.post(
        "/v1/search",
        json={"question": "remote work?", "scope": SCOPE_JSON, "top_k": 3},
    )

    assert response.status_code == 200
    assert response.json()["hits"][0]["chunk_id"] == "c1"
    assert index.calls == [("remote work?", SCOPE, 3)]


def test_api_builds_index_from_active_retrieval_config(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    captured: dict[str, object] = {}
    fake_pool = object()
    fake_index = FakeIndex([_hit()])

    def fake_build(config: str, pool: object) -> FakeIndex:
        captured["config"] = config
        captured["pool"] = pool
        return fake_index

    monkeypatch.setattr(api_module, "get_pool", lambda: fake_pool)
    monkeypatch.setattr(api_module, "build_postgres_index", fake_build)

    index, pool = api_module._build_postgres_index()

    assert ACTIVE_RETRIEVAL_CONFIG == "dense-rerank"
    assert captured == {"config": "dense-rerank", "pool": fake_pool}
    assert index is fake_index
    assert pool is fake_pool


def test_answer_returns_citations() -> None:
    hit = _hit()
    citation = Citation(
        document_id=hit.document_id,
        chunk_id=hit.chunk_id,
        page_start=hit.page_start,
        page_end=hit.page_end,
        quote=hit.text,
        heading_path=hit.heading_path,
    )
    answer = GeneratedAnswer(
        text="Remote work is allowed [1].",
        citations=(citation,),
        evidence=(hit,),
        model="fake",
        abstained=False,
    )
    client = _client(index=FakeIndex([hit]), generator=FakeGenerator(answer))

    response = client.post(
        "/v1/answer",
        json={"question": "remote work?", "scope": SCOPE_JSON, "top_k": 4},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["citations"][0]["chunk_id"] == "c1"
    assert payload["abstained"] is False
    assert payload["generator_model"] == "fake"


def test_stream_emits_tokens_then_done_with_citations() -> None:
    hit = _hit()
    streamer = FakeStreamer(["Remote work is ", "allowed [1]."])
    client = _client(index=FakeIndex([hit]), streamer=streamer)

    with client.stream(
        "POST",
        "/v1/answer/stream",
        json={"question": "remote work?", "scope": SCOPE_JSON, "top_k": 4},
    ) as response:
        assert response.status_code == 200
        assert response.headers["content-type"].startswith("text/event-stream")
        body = "".join(response.iter_text())

    events = _parse_sse(body)
    assert [event for event, _ in events] == ["token", "token", "done"]
    assert events[0][1]["text"] == "Remote work is "
    assert events[1][1]["text"] == "allowed [1]."
    assert events[2][1]["abstained"] is False
    assert events[2][1]["citations"][0]["chunk_id"] == "c1"
    assert streamer.calls[0][0] == "remote work?"


def test_stream_abstains_when_no_hits() -> None:
    streamer = FakeStreamer([ABSTAIN_TEXT])
    client = _client(index=FakeIndex([]), streamer=streamer)

    with client.stream(
        "POST",
        "/v1/answer/stream",
        json={"question": "remote work?", "scope": SCOPE_JSON},
    ) as response:
        body = "".join(response.iter_text())

    events = _parse_sse(body)
    assert events[-1][0] == "done"
    assert events[-1][1]["abstained"] is True
    assert events[-1][1]["citations"] == []
    assert streamer.calls[0][1] == []


def test_answer_reports_usage() -> None:
    hit = _hit()
    answer = GeneratedAnswer(
        text="Remote work is allowed [1].",
        citations=(),
        evidence=(hit,),
        model="fake",
        abstained=False,
        prompt_tokens=12,
        completion_tokens=7,
        total_tokens=19,
    )
    client = _client(index=FakeIndex([hit]), generator=FakeGenerator(answer))

    response = client.post(
        "/v1/answer",
        json={"question": "remote work?", "scope": SCOPE_JSON},
    )

    assert response.status_code == 200
    payload = response.json()
    assert payload["usage"] == {
        "prompt_tokens": 12,
        "completion_tokens": 7,
        "total_tokens": 19,
    }
    assert payload["prompt_version"] == PROMPT_VERSION
    assert payload["retrieval_config_hash"] == active_retrieval_config_hash()
    assert len(payload["retrieval_config_hash"]) == 64


def test_stream_done_reports_usage() -> None:
    hit = _hit()
    streamer = FakeUsageStreamer(["Remote work [1]."])
    client = _client(index=FakeIndex([hit]), streamer=streamer)

    with client.stream(
        "POST",
        "/v1/answer/stream",
        json={"question": "remote work?", "scope": SCOPE_JSON},
    ) as response:
        body = "".join(response.iter_text())

    events = _parse_sse(body)
    assert events[-1][0] == "done"
    assert events[-1][1]["usage"] == {
        "prompt_tokens": 20,
        "completion_tokens": 5,
        "total_tokens": 25,
    }
    assert events[-1][1]["prompt_version"] == PROMPT_VERSION
    assert events[-1][1]["retrieval_config_hash"] == active_retrieval_config_hash()


def test_rewrite_uses_history() -> None:
    rewriter = FakeRewriter("What is the second policy?")
    client = _client(index=FakeIndex([]), rewriter=rewriter)

    response = client.post(
        "/v1/rewrite",
        json={
            "question": "What about the second one?",
            "history": [
                {"role": "user", "content": "List the leave policies."},
                {"role": "assistant", "content": "There are two [1]."},
            ],
        },
    )

    assert response.status_code == 200
    assert response.json() == {"question": "What is the second policy?"}
    assert rewriter.calls == [
        (
            "What about the second one?",
            [
                ("user", "List the leave policies."),
                ("assistant", "There are two [1]."),
            ],
        )
    ]


def test_rewrite_without_history_returns_original() -> None:
    rewriter = FakeRewriter("should not be used")
    client = _client(index=FakeIndex([]), rewriter=rewriter)

    response = client.post(
        "/v1/rewrite",
        json={"question": "  What is the leave policy?  ", "history": []},
    )

    assert response.status_code == 200
    assert response.json() == {"question": "What is the leave policy?"}
    assert rewriter.calls == []


def test_blank_question_rejected() -> None:
    client = _client(index=FakeIndex([]))

    response = client.post(
        "/v1/search",
        json={"question": "   ", "scope": SCOPE_JSON},
    )

    assert response.status_code == 422


def test_internal_token_is_required_when_configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "ai_service_token", SecretStr("secret"))
    client = _client(index=FakeIndex([]))

    response = client.post(
        "/v1/search",
        json={"question": "q", "scope": SCOPE_JSON},
    )
    assert response.status_code == 401

    response = client.post(
        "/v1/search",
        json={"question": "q", "scope": SCOPE_JSON},
        headers={"X-AI-Service-Token": "secret"},
    )
    assert response.status_code == 200


INGEST_FORM = {
    "org_id": "org-1",
    "collection_id": "col-1",
    "document_id": "doc-1",
    "version_id": "ver-1",
}


def test_ingest_returns_pipeline_result(monkeypatch: pytest.MonkeyPatch) -> None:
    captured: dict[str, object] = {}

    def fake_ingest(source_path, **kwargs):
        captured["suffix"] = source_path.suffix
        captured["existed"] = source_path.exists()
        captured.update(kwargs)
        return IngestResult(
            org_id="org-1",
            collection_id="col-1",
            document_id="doc-1",
            version_id="ver-1",
            page_count=5,
            chunk_count=12,
            page_coverage_percent=80.0,
            chunker_version="structure-v1",
            embedding_model="BAAI/bge-small-en-v1.5",
            low_text=False,
        )

    monkeypatch.setattr(api_module, "ingest_document_file", fake_ingest)
    client = _client(index=FakeIndex([]))

    response = client.post(
        "/v1/ingest",
        data={**INGEST_FORM, "activate": "true"},
        files={"file": ("policy.pdf", b"%PDF-1.4 fake", "application/pdf")},
    )

    assert response.status_code == 200
    assert response.json() == {
        "org_id": "org-1",
        "collection_id": "col-1",
        "document_id": "doc-1",
        "version_id": "ver-1",
        "page_count": 5,
        "chunk_count": 12,
        "page_coverage_percent": 80.0,
        "chunker_version": "structure-v1",
        "embedding_model": "BAAI/bge-small-en-v1.5",
        "low_text": False,
    }
    assert captured["suffix"] == ".pdf"
    assert captured["existed"] is True
    assert captured["org_id"] == "org-1"
    assert captured["collection_id"] == "col-1"
    assert captured["document_id"] == "doc-1"
    assert captured["version_id"] == "ver-1"
    assert captured["activate"] is True


def test_ingest_rejects_unsupported_extension() -> None:
    client = _client(index=FakeIndex([]))

    response = client.post(
        "/v1/ingest",
        data=INGEST_FORM,
        files={"file": ("notes.txt", b"hello", "text/plain")},
    )

    assert response.status_code == 415
    assert response.json()["detail"]["code"] == "UNSUPPORTED_FILE_TYPE"


def test_ingest_rejects_empty_file() -> None:
    client = _client(index=FakeIndex([]))

    response = client.post(
        "/v1/ingest",
        data=INGEST_FORM,
        files={"file": ("empty.pdf", b"", "application/pdf")},
    )

    assert response.status_code == 400
    assert response.json()["detail"]["code"] == "EMPTY_FILE"


def test_ingest_maps_typed_ingestion_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    def fake_ingest(source_path, **kwargs):
        raise IngestionError("TOO_MANY_PAGES", "too many pages", status_code=422)

    monkeypatch.setattr(api_module, "ingest_document_file", fake_ingest)
    client = _client(index=FakeIndex([]))

    response = client.post(
        "/v1/ingest",
        data=INGEST_FORM,
        files={
            "file": (
                "big.docx",
                b"fake-docx",
                "application/vnd.openxmlformats-officedocument"
                ".wordprocessingml.document",
            )
        },
    )

    assert response.status_code == 422
    assert response.json()["detail"] == {
        "code": "TOO_MANY_PAGES",
        "message": "too many pages",
    }


def test_ingest_requires_internal_token_when_configured(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "ai_service_token", SecretStr("secret"))
    client = _client(index=FakeIndex([]))

    response = client.post(
        "/v1/ingest",
        data=INGEST_FORM,
        files={"file": ("policy.pdf", b"%PDF-1.4 fake", "application/pdf")},
    )

    assert response.status_code == 401


def test_ingest_corrupt_pdf_returns_typed_parse_failed() -> None:
    client = _client(index=FakeIndex([]))

    response = client.post(
        "/v1/ingest",
        data=INGEST_FORM,
        files={"file": ("broken.pdf", b"not a pdf at all", "application/pdf")},
    )

    assert response.status_code == 422
    assert response.json()["detail"]["code"] == "PARSE_FAILED"
