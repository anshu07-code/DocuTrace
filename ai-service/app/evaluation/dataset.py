"""Gold-question contracts and JSONL loading for retrieval evaluation.

A gold record labels *where* an answer lives, not which chunk won: document,
page(s), and optionally the section heading. That keeps labels valid across
chunking strategies, while the section check prevents unrelated chunks on the
same page from counting as hits.
"""

from __future__ import annotations

import json
from pathlib import Path

from pydantic import Field, ValidationError, field_validator

from app.schemas import Schema

__all__ = ["GoldQuestion", "load_gold"]


class GoldQuestion(Schema):
    """One human-labelled question and the evidence location that answers it."""

    id: str = Field(min_length=1)
    question: str = Field(min_length=1)
    document_id: str = Field(min_length=1)
    pages: tuple[int, ...] = Field(min_length=1)
    section: str | None = None
    answer: str = Field(min_length=1)
    tags: tuple[str, ...] = ()

    @field_validator("id", "question", "document_id", "answer")
    @classmethod
    def _strip_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("value must not be blank")
        return cleaned

    @field_validator("section")
    @classmethod
    def _strip_section(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("section must not be blank when provided")
        return cleaned

    @field_validator("pages")
    @classmethod
    def _sane_pages(cls, value: tuple[int, ...]) -> tuple[int, ...]:
        if any(page < 1 for page in value):
            raise ValueError("pages must be >= 1")
        if len(set(value)) != len(value):
            raise ValueError("pages must be unique")
        return tuple(sorted(value))

    @field_validator("tags")
    @classmethod
    def _clean_tags(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        cleaned = tuple(tag.strip() for tag in value)
        if any(not tag for tag in cleaned):
            raise ValueError("tags must not be blank")
        return cleaned


def load_gold(path: Path) -> list[GoldQuestion]:
    """Load and validate a JSONL gold set; fail loudly on the first bad row."""
    path = Path(path)
    questions: list[GoldQuestion] = []
    seen: set[str] = set()

    for line_number, raw in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        line = raw.strip()
        if not line:
            continue

        try:
            payload = json.loads(line)
        except json.JSONDecodeError as exc:
            raise ValueError(f"{path}:{line_number}: invalid JSON ({exc.msg})") from exc

        if not isinstance(payload, dict):
            raise ValueError(f"{path}:{line_number}: each line must be a JSON object")

        try:
            question = GoldQuestion.model_validate(payload)
        except ValidationError as exc:
            raise ValueError(f"{path}:{line_number}: invalid gold record\n{exc}") from exc

        if question.id in seen:
            raise ValueError(f"{path}:{line_number}: duplicate id {question.id!r}")
        seen.add(question.id)
        questions.append(question)

    if not questions:
        raise ValueError(f"{path}: gold set is empty")
    return questions
