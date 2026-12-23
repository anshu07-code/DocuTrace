"""Internal FastAPI surface for the DocuTrace AI service (Day 13).

The Express backend is the only authorization authority. Every request carries
an explicit ``AccessScope``; this service only enforces it.
"""

from __future__ import annotations

import asyncio
import gc
import json
import logging
import secrets
import tempfile
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated

from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Request,
    UploadFile,
)
from fastapi.responses import StreamingResponse
from starlette.concurrency import run_in_threadpool

from app.api.schemas import (
    AnswerResponse,
    IngestResponse,
    QuestionRequest,
    RewriteRequest,
    RewriteResponse,
    SearchResponse,
    TokenUsageResponse,
)
from app.core.config import settings
from app.db import close_pool, get_pool, ping
from app.generation.generator import (
    ABSTAIN_TEXT,
    AnswerGenerator,
    GenerationError,
    select_citations,
)
from app.generation.prompt import PROMPT_VERSION
from app.generation.rewrite import GeminiQuestionRewriter, QuestionRewriter
from app.generation.streaming import GeminiStreamingGenerator, StreamingAnswerGenerator
from app.graphs.rag import answer_question_graph
from app.ingestion import (
    IngestionError,
    ingest_document_file,
)
from app.retrieval.factory import (
    ACTIVE_RETRIEVAL_CONFIG,
    active_retrieval_config_hash,
    build_postgres_index,
)
from app.retrieval.hybrid import SearchIndex
from app.schemas import RetrievedChunk

__all__ = ["app", "create_app"]

logger = logging.getLogger(__name__)


def _build_postgres_index() -> tuple[SearchIndex, object]:
    pool = get_pool()
    index = build_postgres_index(ACTIVE_RETRIEVAL_CONFIG, pool)
    return index, pool


def require_internal_token(
    x_ai_service_token: str | None = Header(
        default=None,
        alias="X-AI-Service-Token",
    ),
) -> None:
    expected = settings.ai_service_token
    if expected is None:
        if settings.environment.strip().lower() == "production":
            raise HTTPException(
                status_code=503,
                detail="AI_SERVICE_TOKEN is not configured",
            )
        return
    provided = x_ai_service_token or ""
    if not secrets.compare_digest(provided, expected.get_secret_value()):
        raise HTTPException(status_code=401, detail="invalid AI service token")


def get_index(request: Request) -> SearchIndex:
    return request.app.state.index


def get_streamer(request: Request) -> StreamingAnswerGenerator:
    return request.app.state.streamer


def get_generator(request: Request) -> AnswerGenerator | None:
    return request.app.state.generator


def get_rewriter(request: Request) -> QuestionRewriter:
    rewriter = getattr(request.app.state, "rewriter", None)
    if rewriter is None:
        raise HTTPException(status_code=503, detail="rewriter not ready")
    return rewriter


def create_app(
    *,
    index: SearchIndex | None = None,
    streamer: StreamingAnswerGenerator | None = None,
    generator: AnswerGenerator | None = None,
    rewriter: QuestionRewriter | None = None,
) -> FastAPI:
    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        pool = None
        active_index = index
        if active_index is None:
            active_index, pool = _build_postgres_index()

        app.state.index = active_index
        app.state.pool = pool
        app.state.streamer = streamer or GeminiStreamingGenerator()
        app.state.generator = generator
        app.state.rewriter = rewriter or GeminiQuestionRewriter()
        try:
            yield
        finally:
            if pool is not None:
                close_pool()

    app = FastAPI(
        title="DocuTrace AI Service",
        version="0.1.0",
        lifespan=lifespan,
    )

    @app.get("/health/live")
    def health_live() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/health/ready")
    def health_ready(request: Request) -> dict[str, str]:
        if getattr(request.app.state, "index", None) is None:
            raise HTTPException(status_code=503, detail="index not ready")
        pool = getattr(request.app.state, "pool", None)
        if pool is not None:
            try:
                ping()
            except Exception as exc:  # pragma: no cover - exercised with a real DB
                logger.exception("Postgres readiness check failed")
                raise HTTPException(status_code=503, detail="database not ready") from exc
        return {"status": "ok"}

    @app.post(
        "/v1/search",
        response_model=SearchResponse,
        dependencies=[Depends(require_internal_token)],
    )
    def search(
        body: QuestionRequest,
        index: Annotated[SearchIndex, Depends(get_index)],
    ) -> SearchResponse:
        hits = index.search(body.question, body.scope, top_k=body.top_k)
        return SearchResponse(hits=tuple(hits))

    @app.post(
        "/v1/answer",
        response_model=AnswerResponse,
        dependencies=[Depends(require_internal_token)],
    )
    def answer(
        body: QuestionRequest,
        index: Annotated[SearchIndex, Depends(get_index)],
        generator: Annotated[AnswerGenerator | None, Depends(get_generator)],
    ) -> AnswerResponse:
        result = answer_question_graph(
            index,
            body.question,
            body.scope,
            top_k=body.top_k,
            generator=generator,
        )
        return AnswerResponse(
            answer=result.text,
            citations=result.citations,
            abstained=result.abstained,
            generator_model=result.model,
            prompt_version=PROMPT_VERSION,
            retrieval_config_hash=active_retrieval_config_hash(),
            usage=TokenUsageResponse(
                prompt_tokens=result.prompt_tokens,
                completion_tokens=result.completion_tokens,
                total_tokens=result.total_tokens,
            ),
        )

    @app.post(
        "/v1/rewrite",
        response_model=RewriteResponse,
        dependencies=[Depends(require_internal_token)],
    )
    def rewrite(
        body: RewriteRequest,
        rewriter: Annotated[QuestionRewriter, Depends(get_rewriter)],
    ) -> RewriteResponse:
        if not body.history:
            return RewriteResponse(question=body.question)
        history = [(turn.role, turn.content) for turn in body.history]
        try:
            rewritten = rewriter.rewrite(body.question, history)
        except GenerationError as exc:
            raise HTTPException(
                status_code=502,
                detail={
                    "code": "REWRITE_FAILED",
                    "message": str(exc),
                },
            ) from exc
        except Exception as exc:
            logger.exception("question rewrite failed")
            raise HTTPException(
                status_code=502,
                detail={
                    "code": "REWRITE_FAILED",
                    "message": "question rewrite failed",
                },
            ) from exc
        cleaned = rewritten.strip()
        if not cleaned:
            raise HTTPException(
                status_code=502,
                detail={
                    "code": "REWRITE_FAILED",
                    "message": "rewriter returned an empty question",
                },
            )
        return RewriteResponse(question=cleaned)

    @app.post(
        "/v1/answer/stream",
        dependencies=[Depends(require_internal_token)],
    )
    def answer_stream(
        body: QuestionRequest,
        index: Annotated[SearchIndex, Depends(get_index)],
        streamer: Annotated[StreamingAnswerGenerator, Depends(get_streamer)],
    ) -> StreamingResponse:
        hits = index.search(body.question, body.scope, top_k=body.top_k)

        def events() -> Iterator[str]:
            text_parts: list[str] = []
            usage = (0, 0, 0)
            try:
                for delta, stream_usage in _stream_with_usage(
                    streamer, body.question, hits
                ):
                    if stream_usage is not None:
                        usage = stream_usage
                    if not delta:
                        continue
                    text_parts.append(delta)
                    yield _sse("token", {"text": delta})
            except Exception:
                logger.exception("streaming generation failed")
                yield _sse("error", {"message": "generation failed"})
                return

            answer_text = "".join(text_parts)
            if not answer_text.strip():
                yield _sse("error", {"message": "empty generation"})
                return

            abstained = not hits or answer_text.strip().casefold() == ABSTAIN_TEXT.casefold()
            citations = () if abstained else select_citations(answer_text, hits)
            yield _sse(
                "done",
                {
                    "answer": answer_text,
                    "citations": [citation.model_dump(mode="json") for citation in citations],
                    "abstained": abstained,
                    "generator_model": settings.gemini_model,
                    "prompt_version": PROMPT_VERSION,
                    "retrieval_config_hash": active_retrieval_config_hash(),
                    "usage": {
                        "prompt_tokens": usage[0],
                        "completion_tokens": usage[1],
                        "total_tokens": usage[2],
                    },
                },
            )

        return StreamingResponse(
            events(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    @app.post(
        "/v1/ingest",
        response_model=IngestResponse,
        dependencies=[Depends(require_internal_token)],
    )
    async def ingest(
        org_id: Annotated[str, Form(min_length=1)],
        collection_id: Annotated[str, Form(min_length=1)],
        document_id: Annotated[str, Form(min_length=1)],
        version_id: Annotated[str, Form(min_length=1)],
        file: Annotated[UploadFile, File()],
        activate: Annotated[bool, Form()] = True,
    ) -> IngestResponse:
        suffix = Path(file.filename or "").suffix.lower()

        if suffix not in {".pdf", ".docx"}:
            raise HTTPException(
                status_code=415,
                detail={
                    "code": "UNSUPPORTED_FILE_TYPE",
                    "message": "Only PDF and DOCX files are allowed",
                },
            )

        contents = await file.read()

        if not contents:
            raise HTTPException(
                status_code=400,
                detail={
                    "code": "EMPTY_FILE",
                    "message": "Uploaded file is empty",
                },
            )

        temp_path: Path | None = None

        try:
            with tempfile.NamedTemporaryFile(
                delete=False,
                suffix=suffix,
            ) as tmp:
                tmp.write(contents)
                temp_path = Path(tmp.name)

            try:
                result = await run_in_threadpool(
                    ingest_document_file,
                    temp_path,
                    org_id=org_id,
                    collection_id=collection_id,
                    document_id=document_id,
                    version_id=version_id,
                    activate=activate,
                )
            except IngestionError as exc:
                raise HTTPException(
                    status_code=exc.status_code,
                    detail={
                        "code": exc.code,
                        "message": str(exc),
                    },
                ) from exc
        finally:
            if temp_path is not None:
                await _remove_temp_file(temp_path)

        return IngestResponse(
            org_id=result.org_id,
            collection_id=result.collection_id,
            document_id=result.document_id,
            version_id=result.version_id,
            page_count=result.page_count,
            chunk_count=result.chunk_count,
            page_coverage_percent=result.page_coverage_percent,
            chunker_version=result.chunker_version,
            embedding_model=result.embedding_model,
            low_text=result.low_text,
        )

    return app


async def _remove_temp_file(path: Path) -> None:
    """Delete the temp upload; never mask the real ingest error.

    On Windows a corrupt PDF can still be held by PyMuPDF while the original
    exception/traceback is alive, so unlink may raise PermissionError. Retry
    briefly after a GC instead of turning a typed 422 into a 500.
    """
    for attempt in range(3):
        try:
            path.unlink(missing_ok=True)
            return
        except OSError:
            if attempt == 2:
                logger.warning("could not remove temporary ingest file %s", path)
                return
            gc.collect()
            await asyncio.sleep(0.05)


def _stream_with_usage(
    streamer: StreamingAnswerGenerator,
    question: str,
    hits: list[RetrievedChunk],
) -> Iterator[tuple[str, tuple[int, int, int] | None]]:
    """Use usage-aware streaming when available, else keep test doubles simple."""

    with_usage = getattr(streamer, "stream_answer_with_usage", None)
    if callable(with_usage):
        yield from with_usage(question, hits)
        return
    for delta in streamer.stream_answer(question, hits):
        yield delta, None


def _sse(event: str, data: dict[str, object]) -> str:
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    return f"event: {event}\ndata: {payload}\n\n"


app = create_app()
