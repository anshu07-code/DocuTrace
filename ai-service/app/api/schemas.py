"""Request/response contracts for the internal AI HTTP API."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas import AccessScope, Citation, RetrievedChunk

__all__ = [
    "AnswerResponse",
    "QuestionRequest",
    "RewriteRequest",
    "RewriteResponse",
    "RewriteTurn",
    "SearchResponse",
    "TokenUsageResponse",
    "IngestResponse",
]


class TokenUsageResponse(BaseModel):
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_tokens: int = 0


class QuestionRequest(BaseModel):
    question: str
    scope: AccessScope
    top_k: int = Field(default=4, ge=1, le=20)

    @field_validator("question")
    @classmethod
    def _question_not_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("question must not be blank")
        return cleaned


class AnswerResponse(BaseModel):
    answer: str
    citations: tuple[Citation, ...] = ()
    abstained: bool
    generator_model: str | None = None
    prompt_version: str | None = None
    retrieval_config_hash: str | None = None
    usage: TokenUsageResponse = Field(default_factory=TokenUsageResponse)


class RewriteTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str

    @field_validator("content")
    @classmethod
    def _content_not_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("history content must not be blank")
        if len(cleaned) > 8000:
            raise ValueError("history content is too long")
        return cleaned


class RewriteRequest(BaseModel):
    question: str
    history: tuple[RewriteTurn, ...] = Field(default=(), max_length=24)

    @field_validator("question")
    @classmethod
    def _question_not_blank(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("question must not be blank")
        return cleaned


class RewriteResponse(BaseModel):
    question: str


class SearchResponse(BaseModel):
    hits: tuple[RetrievedChunk, ...] = ()


class IngestResponse(BaseModel):
    org_id: str
    collection_id: str
    document_id: str
    version_id: str
    page_count: int
    chunk_count: int
    page_coverage_percent: float
    chunker_version: str
    embedding_model: str
    low_text: bool
