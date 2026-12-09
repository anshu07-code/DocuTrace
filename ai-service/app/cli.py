"""Command line entry point for local pipeline inspection.

Run from ``ai-service/``::

    uv run python -m app.cli parse data/raw/staff_handbook_borders.pdf --headings
    uv run python -m app.cli index data/raw/*.pdf --out data/index/corpus.npz
    uv run python -m app.cli search "password rules" --index data/index/corpus.npz
    uv run python -m app.cli ask "password rules" --index data/index/corpus.npz

The CLI is a debugging tool, not the production API. It reads and embeds real
files so retrieval quality can be eyeballed before any backend exists.
"""

from __future__ import annotations

import argparse
import statistics
import sys
import time
from collections import Counter
from pathlib import Path

from app.chunking.chunker import chunk_document
from app.core.config import settings
from app.generation.pipeline import answer_question
from app.parsers import parse_document
from app.preprocessing import normalize_document
from app.retrieval.local_index import LocalIndex
from app.schemas import AccessScope, Chunk, ParsedDocument

__all__ = ["main"]


def _median(values: list[int]) -> float:
    return float(statistics.median(values)) if values else 0.0


def _print_summary(document: ParsedDocument, *, show_headings: bool) -> None:
    blocks = [block for page in document.pages for block in page.blocks]
    counts = Counter(block.kind for block in blocks)
    prose = [block for block in blocks if block.kind in {"paragraph", "list"}]
    prose_median = _median([len(block.text) for block in prose])
    content_count = len(blocks) - counts["header"] - counts["footer"]
    toc_pages = [page.page_no for page in document.pages if page.is_toc]

    print(f"{document.document_id}  ({document.page_count} pages)")
    print(f"  source  : {document.source_path}")
    print(f"  title   : {document.title!r}")
    print(f"  blocks  : {len(blocks)} total, {content_count} content")
    print("  kinds   : " + ", ".join(f"{kind}={count}" for kind, count in sorted(counts.items())))
    print(f"  prose   : n={len(prose)}, median={prose_median:.0f} chars")
    print(f"  headings: {counts['heading']}, tables: {counts['table']}")
    print(f"  toc     : {toc_pages if toc_pages else 'none'}")

    for warning in document.warnings:
        print(f"  warning : {warning}")

    if show_headings:
        print("  heading outline:")
        for page in document.pages:
            for block in page.blocks:
                if block.kind == "heading":
                    print(f"    p{page.page_no:02d} L{block.level} | {block.text}")


def _run_parse(args: argparse.Namespace) -> int:
    try:
        document = parse_document(
            args.path,
            document_id=args.document_id,
            detect_tables=not args.no_tables,
        )
        if args.normalize:
            document = normalize_document(document)
    except (FileNotFoundError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    _print_summary(document, show_headings=args.headings)

    if args.json is not None:
        args.json.parent.mkdir(parents=True, exist_ok=True)
        args.json.write_text(document.model_dump_json(indent=2), encoding="utf-8")

    if args.normalize:
        print("  norm    : on")
    if args.json is not None:
        print(f"  json    : {args.json}")

    return 0


def _run_index(args: argparse.Namespace) -> int:
    started = time.monotonic()
    all_chunks: list[Chunk] = []

    for number, path in enumerate(args.paths, start=1):
        try:
            document = parse_document(path, detect_tables=not args.no_tables)
            document = normalize_document(document)
            chunks = chunk_document(document, mode=args.mode)
        except (FileNotFoundError, ValueError) as exc:
            print(f"error ({path}): {exc}", file=sys.stderr)
            return 1

        print(
            f"[{number}/{len(args.paths)}] {document.document_id}: "
            f"{len(chunks)} chunks, {document.page_count} pages"
        )
        all_chunks.extend(chunks)

    if not all_chunks:
        print("error: no chunks produced", file=sys.stderr)
        return 1

    print(f"embedding {len(all_chunks)} chunks ...")
    try:
        index = LocalIndex.build(all_chunks)
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    index.save(args.out)
    elapsed = time.monotonic() - started
    print(
        f"saved {args.out} ({len(index.chunks)} chunks, {index.vectors.shape[1]}-d, {elapsed:.1f}s)"
    )
    return 0


def _scope_from_args(args: argparse.Namespace) -> AccessScope:
    if args.doc:
        print(f"scope: documents only -> {', '.join(sorted(args.doc))}")
        return AccessScope(
            tenant_id="cli",
            user_id="dev",
            document_ids=frozenset(args.doc),
        )
    print("scope: allow_all (dev only - never use in production)")
    return AccessScope(tenant_id="cli", user_id="dev", allow_all=True)


def _run_search(args: argparse.Namespace) -> int:
    try:
        index = LocalIndex.load(args.index)
    except (FileNotFoundError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    scope = _scope_from_args(args)

    hits = index.search(args.query, scope, top_k=args.top_k)
    if not hits:
        print("no results (deny-all or nothing allowed)")
        return 0

    for hit in hits:
        heading = " > ".join(hit.heading_path) if hit.heading_path else "(no heading)"
        snippet = " ".join(hit.text.split())
        if len(snippet) > 100:
            snippet = f"{snippet[:100]} ..."
        print(f"  {hit.rank}. score={hit.score:.4f}  p{hit.page_start}-{hit.page_end}  {heading}")
        print(f"      {snippet!r}")

    return 0


def _run_ask(args: argparse.Namespace) -> int:
    try:
        index = LocalIndex.load(args.index)
    except (FileNotFoundError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    scope = _scope_from_args(args)
    try:
        result = answer_question(index, args.question, scope, top_k=args.top_k)
    except Exception as exc:  # CLI boundary: show a clean error, not a traceback
        print(f"error: {exc}", file=sys.stderr)
        return 1

    print("\nanswer:")
    print(result.text)

    if result.citations:
        print("\ncitations:")
        cited = {citation.chunk_id for citation in result.citations}
        for number, hit in enumerate(result.evidence, start=1):
            if hit.chunk_id not in cited:
                continue
            heading = " > ".join(hit.heading_path) if hit.heading_path else "(no heading)"
            snippet = " ".join(hit.text.split())
            if len(snippet) > 100:
                snippet = f"{snippet[:100]} ..."
            print(f"  [{number}] p{hit.page_start}-{hit.page_end}  {heading}")
            print(f"      {snippet!r}")
    elif result.abstained:
        print("\n(abstained: no supporting evidence cited)")
    else:
        print("\n(warning: answer contains no valid citations)")

    return 0


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="docutrace-ai",
        description="Inspect parsing, chunking and retrieval locally.",
    )
    commands = parser.add_subparsers(dest="command", required=True)

    parse_command = commands.add_parser("parse", help="parse one PDF or DOCX and print a summary")
    parse_command.add_argument("path", type=Path, help="path to a PDF or DOCX file")
    parse_command.add_argument(
        "--headings", action="store_true", help="print the detected heading outline"
    )
    parse_command.add_argument(
        "--normalize",
        action="store_true",
        help="apply Unicode normalisation (NFKC + quote/dash folding) before printing",
    )
    parse_command.add_argument(
        "--no-tables",
        action="store_true",
        help="skip table detection (faster, but table headers may look like headings)",
    )
    parse_command.add_argument(
        "--document-id", default=None, help="override the document id (default: file stem)"
    )
    parse_command.add_argument(
        "--json",
        type=Path,
        default=None,
        metavar="PATH",
        help="write the full ParsedDocument JSON to PATH",
    )

    index_command = commands.add_parser(
        "index",
        help="parse -> normalize -> chunk -> embed -> save a .npz index",
    )
    index_command.add_argument(
        "paths", nargs="+", type=Path, metavar="PATH", help="one or more PDF/DOCX files"
    )
    index_command.add_argument(
        "--out",
        type=Path,
        default=settings.index_dir / "corpus.npz",
        metavar="PATH",
        help="where to write the .npz index (default: data/index/corpus.npz)",
    )
    index_command.add_argument(
        "--mode",
        choices=("fixed", "recursive", "structure"),
        default="structure",
        help="chunking mode (default: structure)",
    )
    index_command.add_argument(
        "--no-tables",
        action="store_true",
        help="skip table detection while parsing",
    )

    search_command = commands.add_parser("search", help="load an index and run one dense query")
    search_command.add_argument("query", type=str, help="natural-language question")
    search_command.add_argument(
        "--index",
        type=Path,
        default=settings.index_dir / "corpus.npz",
        metavar="PATH",
        help="index to load (default: data/index/corpus.npz)",
    )
    search_command.add_argument("--top-k", type=int, default=5, help="how many hits to print")
    search_command.add_argument(
        "--doc",
        action="append",
        default=[],
        metavar="DOC_ID",
        help="restrict search to a document id; repeatable",
    )

    ask_command = commands.add_parser(
        "ask",
        help="retrieve evidence and generate a grounded answer",
    )
    ask_command.add_argument("question", type=str, help="natural-language question")
    ask_command.add_argument(
        "--index",
        type=Path,
        default=settings.index_dir / "corpus.npz",
        metavar="PATH",
        help="index to load (default: data/index/corpus.npz)",
    )
    ask_command.add_argument(
        "--top-k",
        type=int,
        default=4,
        help="evidence chunks to send to Gemini",
    )
    ask_command.add_argument(
        "--doc",
        action="append",
        default=[],
        metavar="DOC_ID",
        help="restrict evidence to a document id; repeatable",
    )

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = _build_parser()
    args = parser.parse_args(argv)

    handlers = {
        "parse": _run_parse,
        "index": _run_index,
        "search": _run_search,
        "ask": _run_ask,
    }
    handler = handlers.get(args.command)
    if handler is None:
        parser.error(f"unknown command: {args.command}")
    return handler(args)


if __name__ == "__main__":
    raise SystemExit(main())
