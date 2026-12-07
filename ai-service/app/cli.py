"""Command line entry point for local pipeline inspection.

Run from ``ai-service/``::

    uv run python -m app.cli parse data/raw/staff_handbook_borders.pdf --headings

The CLI is a debugging tool, not the production API. It prints enough detail to
judge a parse (block counts, median prose length, headings, warnings) without
dumping every page.
"""

from __future__ import annotations

import argparse
import statistics
import sys
from collections import Counter
from pathlib import Path

from app.parsers import parse_document
from app.preprocessing import normalize_document
from app.schemas import ParsedDocument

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


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="docutrace-ai",
        description="Inspect PDF parsing before chunking and retrieval.",
    )
    commands = parser.add_subparsers(dest="command", required=True)

    parse_command = commands.add_parser("parse", help="parse one PDF or DOCX and print a summary")
    parse_command.add_argument("path", type=Path, help="path to a PDF or DOCX file")
    parse_command.add_argument(
        "--headings",
        action="store_true",
        help="print the detected heading outline",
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
        "--document-id",
        default=None,
        help="override the document id (default: PDF file stem)",
    )
    parse_command.add_argument(
        "--json",
        type=Path,
        default=None,
        metavar="PATH",
        help="write the full ParsedDocument JSON to PATH",
    )

    args = parser.parse_args(argv)

    if args.command != "parse":
        parser.error(f"unknown command: {args.command}")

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


if __name__ == "__main__":
    raise SystemExit(main())
