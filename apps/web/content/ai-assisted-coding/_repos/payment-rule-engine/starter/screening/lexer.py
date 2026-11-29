"""Turn a condition string into tokens. Part 1 starts here."""
from __future__ import annotations

import enum
from dataclasses import dataclass


class Kind(enum.Enum):
    FIELD = "field"
    STRING = "string"
    NUMBER = "number"
    OP = "op"
    AND = "and"
    OR = "or"
    LPAREN = "("
    RPAREN = ")"
    END = "end"


@dataclass(frozen=True)
class Token:
    """One token. `column` is the 1-based position of its first character in the condition text."""

    kind: Kind
    text: str
    column: int


def tokenize(text: str) -> list[Token]:
    """Split a condition into tokens, ending with one END token.

    Raises RuleSyntaxError (with a column) for text it cannot read.
    """
    raise NotImplementedError("tokenize is not written yet")
