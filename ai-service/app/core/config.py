"""Typed settings for the AI service.

Values are read from ``ai-service/.env``; real environment variables take
precedence over that file. Everything is validated once, at import time, so a
bad configuration fails immediately instead of producing silent nonsense later.
"""

from __future__ import annotations

import os
from pathlib import Path
from typing import Self

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# ai-service/app/core/config.py -> ai-service/
BASE_DIR = Path(__file__).resolve().parents[2]


os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BASE_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # --- Embeddings -------------------------------------------------------
    embedding_model: str = "BAAI/bge-small-en-v1.5"
    embedding_dim: int = Field(default=384, gt=0)

    # Applied to QUERIES only, never to documents. The trailing space is part
    # of the BGE instruction and is enforced by the validator below.
    query_prefix: str = "Represent this sentence for searching relevant passages: "

    # --- Reranking --------------------------------------------------------
    reranker_model: str = "cross-encoder/ms-marco-MiniLM-L-6-v2"
    rerank_candidate_k: int = Field(default=10, gt=0)
    rerank_batch_size: int = Field(default=16, gt=0)
    rerank_max_length: int = Field(default=512, gt=0)

    # --- Hybrid retrieval (Day 9a) ----------------------------------------
    hybrid_dense_k: int = Field(default=30, gt=0)
    hybrid_keyword_k: int = Field(default=30, gt=0)
    hybrid_candidate_k: int = Field(default=40, gt=0)
    hybrid_rrf_k: int = Field(default=60, gt=0)

    # --- Chunking (tokens, counted with the embedding tokenizer) ----------
    chunk_target_tokens: int = Field(default=400, gt=0)
    chunk_max_tokens: int = Field(default=480, gt=0)
    chunk_overlap_tokens: int = Field(default=80, ge=0)

    # --- Paths ------------------------------------------------------------
    data_dir: Path = Path("data")
    index_dir: Path = Path("data/index")

    # --- Database ------------------------------------------------
    environment: str = "local"
    database_url: SecretStr | None = None

    db_pool_min_size: int = Field(default=1, ge=0)
    db_pool_max_size: int = Field(default=10, ge=1)
    db_pool_timeout_s: float = Field(default=5.0, gt=0)
    db_statement_timeout_ms: int = Field(default=5000, gt=0)
    db_hnsw_ef_search: int = Field(default=100, gt=0)
    db_disable_prepared_statements: bool = False

    # --- Generation (optional until Day 5) --------------------------------
    gemini_api_key: SecretStr | None = None
    gemini_model: str = "gemini-3.5-flash-lite"

    # --- Internal service auth (optional until Day 12) --------------------
    ai_service_token: SecretStr | None = None

    # --- Ingestion limits ------------------------------------------------
    max_ingest_pages: int = Field(default=500, gt=0)
    low_text_coverage_threshold_percent: float = Field(
        default=30.0,
        ge=0,
        le=100,
    )

    @field_validator("query_prefix")
    @classmethod
    def _query_prefix_must_end_with_space(cls, value: str) -> str:
        if not value.endswith(" "):
            raise ValueError(
                "QUERY_PREFIX must end with a space; BGE expects "
                "'<instruction>: ' before the query text"
            )
        return value

    @field_validator("gemini_api_key", "ai_service_token", "database_url", mode="before")
    @classmethod
    def _blank_secret_means_unset(cls, value: object) -> object:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @model_validator(mode="after")
    def _chunk_budget_is_sane(self) -> Self:
        if self.chunk_overlap_tokens >= self.chunk_target_tokens:
            raise ValueError("CHUNK_OVERLAP_TOKENS must be smaller than CHUNK_TARGET_TOKENS")
        if self.chunk_target_tokens > self.chunk_max_tokens:
            raise ValueError("CHUNK_TARGET_TOKENS must be <= CHUNK_MAX_TOKENS")
        return self

    @model_validator(mode="after")
    def _make_paths_absolute(self) -> Self:
        # Resolve against ai-service/, never the current working directory.
        if not self.data_dir.is_absolute():
            self.data_dir = (BASE_DIR / self.data_dir).resolve()
        if not self.index_dir.is_absolute():
            self.index_dir = (BASE_DIR / self.index_dir).resolve()
        return self

    @model_validator(mode="after")
    def _db_pool_is_sane(self) -> Self:
        if self.db_pool_max_size < self.db_pool_min_size:
            raise ValueError("DB_POOL_MAX_SIZE must be >= DB_POOL_MIN_SIZE")
        return self


settings = Settings()
