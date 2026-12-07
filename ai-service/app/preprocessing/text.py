"""Normalisation between parsing and chunking.

``normalize_text`` is a pure string function (NFKC + quote/dash folding +
whitespace collapse) and ``normalize_document`` applies it to every block of a
:class:`ParsedDocument`, dropping blocks that collapse to empty and ignoring
nothing else.

Why these choices:

* **NFKC** unifies visually identical characters (ligatures ``ﬁ`` -> ``fi``,
  full-width ``Ａ`` -> ``A``) so embedding and Postgres FTS see the same
  string for the same word.
* **Quote/dash folding** maps curly quotes and en/em dashes to ASCII. Without
  it, ``"What's"`` and ``"What\xe2\x80\x99s"`` never match in FTS.
* **Whitespace collapse** turns NBSP, thin space, and line breaks inside a
  block into single spaces. Block boundaries are preserved; only in-block
  layout spacing is lost.
* **No case folding, no lemmatization, no stopwords here.** That is retrieval
  policy (Day 4-7), not text cleaning, and it would change displayed quotes.

The function is deterministic and idempotent: ``normalize(normalize(x))`` is
``normalize(x)``, which matters because the CLI and the backend both call it.
"""

from __future__ import annotations

import re
import unicodedata

from app.schemas import Page, ParsedDocument, TextBlock

__all__ = ["normalize_text", "normalize_document"]

_ZERO_WIDTH_RE = re.compile(r"[\u200b-\u200f\ufeff\u2060\u200d]")
_CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_WHITESPACE_RE = re.compile(r"\s+")

_QUOTES_DASHES = str.maketrans(
    {
        "\u2018": "'",  # ‘
        "\u2019": "'",  # ’
        "\u201a": "'",  # ‚
        "\u201b": "'",  # ‛
        "\u201c": '"',  # “
        "\u201d": '"',  # ”
        "\u201e": '"',  # „
        "\u201f": '"',  # ‟
        "\u2010": "-",  # hyphen
        "\u2011": "-",  # non-breaking hyphen
        "\u2012": "-",  # figure dash
        "\u2013": "-",  # en dash
        "\u2014": "-",  # em dash
        "\u2212": "-",  # minus sign
        "\u2026": "...",  # ellipsis
        "\u00a0": " ",  # no-break space
        "\u2007": " ",  # figure space
        "\u202f": " ",  # narrow no-break space
        "\u00ad": "",  # soft hyphen
    }
)


def normalize_text(text: str) -> str:
    """Normalise one string; returns ``""`` for empty/whitespace input."""
    text = text.translate(_QUOTES_DASHES)
    text = unicodedata.normalize("NFKC", text)
    text = _ZERO_WIDTH_RE.sub("", text)
    text = _CONTROL_RE.sub(" ", text)
    return _WHITESPACE_RE.sub(" ", text).strip()


def normalize_document(document: ParsedDocument) -> ParsedDocument:
    """Return a copy of ``document`` with every block normalised.

    Blocks that normalise to empty are removed (for example a line that was
    only a bullet glyph). The block ids of the survivors are preserved.
    """
    normalized_pages: list[Page] = []
    dropped = 0

    for page in document.pages:
        normalized_blocks: list[TextBlock] = []
        for block in page.blocks:
            cleaned = normalize_text(block.text)
            if not cleaned:
                dropped += 1
                continue
            normalized_blocks.append(block.model_copy(update={"text": cleaned}))
        normalized_pages.append(page.model_copy(update={"blocks": tuple(normalized_blocks)}))

    title = normalize_text(document.title) if document.title else None

    warnings = list(document.warnings)
    if dropped:
        warnings.append(f"normalisation dropped {dropped} block(s) that collapsed to empty")

    return document.model_copy(
        update={
            "title": title or None,
            "pages": tuple(normalized_pages),
            "warnings": tuple(warnings),
        }
    )
