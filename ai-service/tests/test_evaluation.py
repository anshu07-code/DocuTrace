"""Evaluation contract tests (Day 6)."""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest
from pydantic import ValidationError

from app.evaluation import (
    GoldQuestion,
    aggregate,
    evaluate,
    is_relevant,
    load_gold,
    misses,
    ndcg_at_k,
    normalise_k_values,
    recall_at_k,
    reciprocal_rank,
    relevant_ranks,
    score_question,
)
from app.schemas import AccessScope, RetrievedChunk

SECTION = "3.8 Remote Working"


def _question(
    *,
    qid: str = "q1",
    question: str = "question?",
    document_id: str = "doc-a",
    pages: tuple[int, ...] = (5,),
    section: str | None = SECTION,
) -> GoldQuestion:
    return GoldQuestion(
        id=qid,
        question=question,
        document_id=document_id,
        pages=pages,
        section=section,
        answer="answer",
        tags=(),
    )


def _hit(
    *,
    document_id: str = "doc-a",
    chunk_id: str = "c1",
    page_start: int = 5,
    page_end: int | None = None,
    heading: tuple[str, ...] = ("3.Policy", SECTION),
    rank: int = 1,
) -> RetrievedChunk:
    end = page_start if page_end is None else page_end
    return RetrievedChunk(
        chunk_id=chunk_id,
        document_id=document_id,
        ordinal=0,
        text="evidence",
        token_count=1,
        page_start=page_start,
        page_end=end,
        heading_path=heading,
        block_ids=(f"{chunk_id}-b",),
        score=1.0 / rank,
        rank=rank,
    )


def _record(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "id": "q1",
        "question": " question? ",
        "document_id": "doc-a",
        "pages": [5, 3],
        "section": f" {SECTION} ",
        "answer": "answer",
        "tags": ["a", "b"],
    }
    base.update(overrides)
    return base


def _write_lines(path: Path, *lines: str) -> Path:
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


def test_gold_v2_is_additive_and_balanced() -> None:
    data_dir = Path(__file__).resolve().parents[1] / "data" / "eval"
    v1_lines = (data_dir / "gold_v1.jsonl").read_text(encoding="utf-8").splitlines()
    v2_lines = (data_dir / "gold_v2.jsonl").read_text(encoding="utf-8").splitlines()

    assert len(v1_lines) == 30
    assert len(v2_lines) == 50
    assert v2_lines[: len(v1_lines)] == v1_lines

    questions = load_gold(data_dir / "gold_v2.jsonl")
    assert len(questions) == 50
    counts: dict[str, int] = {}
    for question in questions:
        counts[question.document_id] = counts.get(question.document_id, 0) + 1
    assert set(counts.values()) == {10}
    assert len(counts) == 5


def test_gold_v3_only_canonicalises_parser_fix_section() -> None:
    data_dir = Path(__file__).resolve().parents[1] / "data" / "eval"
    v2_lines = (data_dir / "gold_v2.jsonl").read_text(encoding="utf-8").splitlines()
    v3_lines = (data_dir / "gold_v3.jsonl").read_text(encoding="utf-8").splitlines()

    assert len(v3_lines) == 50
    changed = [
        (index, old, new)
        for index, (old, new) in enumerate(zip(v2_lines, v3_lines, strict=True))
        if old != new
    ]
    assert len(changed) == 1
    _, old_line, new_line = changed[0]
    assert '"id":"strathclyde-05"' in old_line
    assert '"section":"5.Non-compliance"' in old_line
    assert '"section":"5. Non-compliance"' in new_line

    v2 = load_gold(data_dir / "gold_v2.jsonl")
    v3 = load_gold(data_dir / "gold_v3.jsonl")
    assert [question.id for question in v3] == [question.id for question in v2]
    assert [question.document_id for question in v3] == [q.document_id for q in v2]
    assert [question.pages for question in v3] == [q.pages for q in v2]
    assert [question.question for question in v3] == [q.question for q in v2]
    assert [question.answer for question in v3] == [q.answer for q in v2]
    assert [question.tags for question in v3] == [q.tags for q in v2]
    section_changes = [
        (old.id, old.section, new.section)
        for old, new in zip(v2, v3, strict=True)
        if old.section != new.section
    ]
    assert section_changes == [("strathclyde-05", "5.Non-compliance", "5. Non-compliance")]


def test_load_gold_reads_jsonl_and_normalises(tmp_path: Path) -> None:
    path = _write_lines(
        tmp_path / "gold.jsonl",
        json.dumps(_record()),
        "",
        json.dumps(_record(id="q2", pages=[9])),
    )

    questions = load_gold(path)

    assert [question.id for question in questions] == ["q1", "q2"]
    assert questions[0].question == "question?"
    assert questions[0].pages == (3, 5)
    assert questions[0].section == SECTION
    assert questions[0].tags == ("a", "b")


def test_load_gold_rejects_duplicate_ids(tmp_path: Path) -> None:
    path = _write_lines(
        tmp_path / "gold.jsonl",
        json.dumps(_record()),
        json.dumps(_record()),
    )

    with pytest.raises(ValueError, match="duplicate id"):
        load_gold(path)


def test_load_gold_rejects_invalid_json(tmp_path: Path) -> None:
    path = _write_lines(tmp_path / "gold.jsonl", "{not json}")

    with pytest.raises(ValueError, match="invalid JSON"):
        load_gold(path)


def test_load_gold_rejects_empty_file(tmp_path: Path) -> None:
    path = _write_lines(tmp_path / "gold.jsonl", "", "   ")

    with pytest.raises(ValueError, match="empty"):
        load_gold(path)


def test_load_gold_rejects_invalid_record(tmp_path: Path) -> None:
    path = _write_lines(tmp_path / "gold.jsonl", json.dumps(_record(pages=[0])))

    with pytest.raises(ValueError, match="invalid gold record"):
        load_gold(path)


def test_gold_rejects_duplicate_pages() -> None:
    with pytest.raises(ValidationError, match="pages must be unique"):
        _question(pages=(5, 5))


def test_is_relevant_checks_document_page_and_section() -> None:
    question = _question()

    assert is_relevant(_hit(), question)
    assert not is_relevant(_hit(document_id="doc-b"), question)
    assert not is_relevant(_hit(page_start=6), question)
    assert not is_relevant(_hit(heading=("3.Policy", "3.9 Other")), question)


def test_is_relevant_falls_back_to_page_without_headings() -> None:
    assert is_relevant(_hit(heading=()), _question())
    assert is_relevant(_hit(heading=("anything",)), _question(section=None))


def test_relevant_ranks_dedupes_pages_and_skips_wrong_sections() -> None:
    question = _question()
    hits = [
        _hit(chunk_id="c1", heading=("Other",), rank=1),
        _hit(chunk_id="c2", rank=2),
        _hit(chunk_id="c3", rank=3),
        _hit(chunk_id="c4", rank=4),
    ]

    assert relevant_ranks(hits, question) == (2,)


def test_relevant_ranks_finds_each_gold_page_once() -> None:
    question = _question(pages=(5, 6))
    hits = [
        _hit(chunk_id="c1", page_start=5, rank=1),
        _hit(chunk_id="c2", page_start=6, rank=2),
        _hit(chunk_id="c3", page_start=6, rank=3),
    ]

    assert relevant_ranks(hits, question) == (1, 2)


def test_relevant_ranks_credits_all_pages_covered_by_one_hit() -> None:
    question = _question(pages=(5, 6))
    hits = [
        _hit(chunk_id="c1", page_start=5, page_end=6, rank=1),
        _hit(chunk_id="c2", page_start=6, rank=2),
    ]

    assert relevant_ranks(hits, question) == (1, 1)


def test_ndcg_credits_pages_grouped_under_one_hit() -> None:
    assert ndcg_at_k((1, 1), 2, 5) == pytest.approx(1.0)
    assert ndcg_at_k((1, 2), 2, 5) == pytest.approx(1.0)
    assert ndcg_at_k((2, 2), 2, 5) == pytest.approx(1 / math.log2(3))


def test_metrics_perfect_rank_one() -> None:
    assert recall_at_k((1,), 1, 1) == 1.0
    assert reciprocal_rank((1,)) == 1.0
    assert ndcg_at_k((1,), 1, 1) == 1.0


def test_metrics_rank_three() -> None:
    assert recall_at_k((3,), 1, 1) == 0.0
    assert recall_at_k((3,), 1, 3) == 1.0
    assert reciprocal_rank((3,)) == pytest.approx(1 / 3)
    assert ndcg_at_k((3,), 1, 1) == 0.0
    assert ndcg_at_k((3,), 1, 3) == pytest.approx(0.5)


def test_metrics_handle_no_relevant_hits() -> None:
    assert recall_at_k((), 1, 5) == 0.0
    assert reciprocal_rank(()) == 0.0
    assert ndcg_at_k((), 1, 5) == 0.0


def test_metrics_partial_multi_page_recall() -> None:
    ideal = 1.0 + 1.0 / math.log2(3)

    assert recall_at_k((1,), 2, 5) == 0.5
    assert ndcg_at_k((1,), 2, 5) == pytest.approx(1.0 / ideal)


def test_normalise_k_values() -> None:
    assert normalise_k_values([5, 1, 3, 3]) == (1, 3, 5)

    with pytest.raises(ValueError, match="positive"):
        normalise_k_values([0])
    with pytest.raises(ValueError, match="at least one"):
        normalise_k_values([])


def test_score_question_records_ranking() -> None:
    score = score_question(_question(), [_hit()], (1, 3, 5))

    assert score.ranks == (1,)
    assert score.recall_at_k == {1: 1.0, 3: 1.0, 5: 1.0}
    assert score.ndcg_at_k == {1: 1.0, 3: 1.0, 5: 1.0}
    assert score.reciprocal_rank == 1.0


def test_aggregate_means_scores() -> None:
    question = _question()
    found = score_question(question, [_hit()], (1, 5))
    missing = score_question(question, [], (1, 5))

    metrics = aggregate([found, missing], (1, 5))

    assert metrics.count == 2
    assert metrics.recall_at_k == {1: 0.5, 5: 0.5}
    assert metrics.mrr == 0.5
    assert metrics.ndcg_at_k == {1: 0.5, 5: 0.5}

    with pytest.raises(ValueError, match="zero scores"):
        aggregate([], (1, 5))


class _FakeIndex:
    def __init__(self, hits: dict[str, list[RetrievedChunk]]) -> None:
        self._hits = hits
        self.chunks = [object(), object(), object()]
        self.calls: list[tuple[str, AccessScope, int]] = []

    def search(
        self,
        query: str,
        scope: AccessScope,
        *,
        top_k: int = 5,
    ) -> list[RetrievedChunk]:
        self.calls.append((query, scope, top_k))
        return self._hits.get(query, [])[:top_k]


def test_evaluate_uses_allow_all_and_max_k() -> None:
    q1 = _question(qid="q1", question="q1", pages=(5,))
    q2 = _question(
        qid="q2",
        question="q2",
        document_id="doc-b",
        pages=(9,),
        section=None,
    )
    index = _FakeIndex(
        {
            "q1": [_hit(chunk_id="c1", rank=1)],
            "q2": [_hit(document_id="doc-b", chunk_id="c2", page_start=9, heading=())],
        }
    )

    report = evaluate(index, [q1, q2], k_values=(1, 5))

    assert report.index_size == 3
    assert report.k_values == (1, 5)
    assert report.overall.recall_at_k == {1: 1.0, 5: 1.0}
    assert report.overall.mrr == 1.0
    assert set(report.by_document) == {"doc-a", "doc-b"}
    assert report.by_document["doc-a"].count == 1
    assert index.calls[0][0] == "q1"
    assert index.calls[0][1].allow_all is True
    assert [call[2] for call in index.calls] == [5, 5]


def test_misses_returns_only_incomplete_questions() -> None:
    q1 = _question(qid="q1", question="q1")
    q2 = _question(qid="q2", question="q2", document_id="doc-b")
    index = _FakeIndex(
        {
            "q1": [_hit()],
            "q2": [_hit(document_id="doc-c")],
        }
    )

    report = evaluate(index, [q1, q2], k_values=(1,))

    assert [score.question.id for score in misses(report, 1)] == ["q2"]
    with pytest.raises(ValueError, match="not part"):
        misses(report, 5)


def test_evaluate_rejects_empty_gold_set() -> None:
    with pytest.raises(ValueError, match="at least one gold question"):
        evaluate(_FakeIndex({}), [], k_values=(1,))


def test_evaluate_rejects_duplicate_ids() -> None:
    question = _question(qid="duplicate")

    with pytest.raises(ValueError, match="unique"):
        evaluate(_FakeIndex({}), [question, question], k_values=(1,))
