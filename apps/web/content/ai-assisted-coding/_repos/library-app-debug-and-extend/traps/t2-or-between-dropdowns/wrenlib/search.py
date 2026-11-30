"""Book table search (LIB-204): a text box and two dropdowns. See PRODUCT_REQUEST.md and DECISIONS.md.

- The text matches title and author only, ignoring case and accents. Every word must appear in one of the
  two fields; a word may be part of a longer word.
- `genre` and `format` take the codes in config.GENRES and config.FORMATS. Blank means any.
- Everything combines with AND, with each other and with the branch picker.
"""
from __future__ import annotations

from dataclasses import dataclass

from . import config
from .textutil import fold
from .web import ParamError

MAX_QUERY_LENGTH = 100


@dataclass(frozen=True)
class Criteria:
    """What the search box and the two dropdowns ask for. The empty Criteria matches every row."""

    words: tuple[str, ...] = ()
    genre: str | None = None
    format: str | None = None

    def matches(self, row) -> bool:
        book = row.book
        picked = [(want, have) for want, have in ((self.genre, book.genre), (self.format, book.format))
                  if want is not None]
        if picked and not any(want == have for want, have in picked):
            return False
        if self.words:
            text = fold(book.title) + " " + fold(book.author)
            return all(word in text for word in self.words)
        return True


def _choice(query: dict, name: str, allowed: tuple[str, ...]) -> str | None:
    """A dropdown value: one of `allowed`, or None when blank (the "All" option)."""
    raw = str(query.get(name) or "").strip()
    if not raw:
        return None
    if raw not in allowed:
        raise ParamError(name, f"{name} must be one of {', '.join(allowed)}, not {raw!r}")
    return raw


def parse_criteria(query: dict) -> Criteria:
    """Read q, genre and format from the query. Raises ParamError, which the handler turns into a 400."""
    text = str(query.get("q") or "").strip()
    if len(text) > MAX_QUERY_LENGTH:
        raise ParamError("q", f"q must be at most {MAX_QUERY_LENGTH} characters")
    return Criteria(
        words=tuple(fold(text).split()),
        genre=_choice(query, "genre", config.GENRES),
        format=_choice(query, "format", config.FORMATS),
    )
