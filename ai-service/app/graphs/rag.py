from __future__ import annotations

from langgraph.graph import END, START, StateGraph

from app.core.config import settings
from app.generation.generator import (
    ABSTAIN_TEXT,
    AnswerGenerator,
    GeminiGenerator,
    GeneratedAnswer,
)
from app.generation.pipeline import SearchIndex
from app.graphs.state import RagState
from app.schemas import AccessScope


def _abstain() -> GeneratedAnswer:
    return GeneratedAnswer(
        text=ABSTAIN_TEXT,
        citations=(),
        evidence=(),
        model=settings.gemini_model,
        abstained=True,
    )


def build_rag_graph(
    index: SearchIndex,
    generator: AnswerGenerator | None = None,
):
    active = generator

    def retrieve(state: RagState) -> RagState:
        hits = index.search(
            state["question"],
            state["scope"],
            top_k=state.get("top_k", 4),
        )
        return {"hits": hits}

    def sufficiency(state: RagState) -> RagState:
        return {"sufficient": bool(state.get("hits"))}

    def route_after_sufficiency(state: RagState) -> str:
        return "generate" if state.get("sufficient") else "abstain"

    def generate(state: RagState) -> RagState:
        nonlocal active
        if active is None:
            active = GeminiGenerator()
        return {"answer": active.answer(state["question"], state["hits"])}

    def abstain(state: RagState) -> RagState:
        return {"answer": _abstain()}

    graph = StateGraph(RagState)
    graph.add_node("retrieve", retrieve)
    graph.add_node("sufficiency", sufficiency)
    graph.add_node("generate", generate)
    graph.add_node("abstain", abstain)

    graph.add_edge(START, "retrieve")
    graph.add_edge("retrieve", "sufficiency")
    graph.add_conditional_edges(
        "sufficiency",
        route_after_sufficiency,
        {"generate": "generate", "abstain": "abstain"},
    )
    graph.add_edge("generate", END)
    graph.add_edge("abstain", END)

    return graph.compile()


def answer_question_graph(
    index: SearchIndex,
    question: str,
    scope: AccessScope,
    *,
    top_k: int = 4,
    generator: AnswerGenerator | None = None,
) -> GeneratedAnswer:
    cleaned = question.strip()
    if not cleaned:
        raise ValueError("question must not be blank")

    graph = build_rag_graph(index, generator)
    result = graph.invoke(
        {
            "question": cleaned,
            "scope": scope,
            "top_k": top_k,
        }
    )
    return result["answer"]
