"""Errors the screening package raises on purpose. Anything else escaping is a bug."""
from __future__ import annotations


class ScreeningError(Exception):
    """Base class, so the CLI can catch every expected failure in one place."""


class RuleSyntaxError(ScreeningError):
    """A rule could not be read.

    `line` is the 1-based line in the rules file (None until the engine knows which rule failed).
    `column` is the 1-based position inside the condition text, or None if it is not known.
    """

    def __init__(self, message: str, line: int | None = None, column: int | None = None):
        self.message = message
        self.line = line
        self.column = column
        super().__init__(str(self))

    def with_line(self, line: int) -> "RuleSyntaxError":
        """Return a copy that knows its line number. The parser sees one condition, not the file."""
        return RuleSyntaxError(self.message, line=line, column=self.column)

    def __str__(self) -> str:
        where = []
        if self.line is not None:
            where.append(f"line {self.line}")
        if self.column is not None:
            where.append(f"column {self.column}")
        return f"{', '.join(where)}: {self.message}" if where else self.message


class DataError(ScreeningError):
    """A transactions file row could not be read."""

    def __init__(self, message: str, line: int):
        self.message = message
        self.line = line
        super().__init__(f"line {line}: {message}")
