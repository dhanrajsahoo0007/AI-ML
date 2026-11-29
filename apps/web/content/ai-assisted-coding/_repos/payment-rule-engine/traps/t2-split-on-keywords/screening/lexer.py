"""Turn a condition string into tokens.

Quoted strings are read whole before anything else looks at the text, so a value such as
"Salt and Pepper Diner" or "Kiosk (Pier 3)" can never be mistaken for keywords or brackets.
"""
from __future__ import annotations

import enum
import re
from dataclasses import dataclass

from .errors import RuleSyntaxError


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


# Order matters: two-character operators before one-character ones. A number is scanned greedily as
# "digit then word characters or dots" and validated afterwards, so "1.2.3" and "5000abc" are reported
# as bad numbers instead of being split into confusing pieces.
_SCANNER = re.compile(
    r"""
      (?P<space>\s+)
    | (?P<string>"(?:[^"\\]|\\["\\])*")
    | (?P<number>\d[\w.]*)
    | (?P<word>[A-Za-z_]\w*)
    | (?P<op>==|!=|<=|>=|<|>)
    | (?P<lparen>\()
    | (?P<rparen>\))
    """,
    re.VERBOSE,
)
_NUMBER = re.compile(r"\d+(?:\.\d+)?")
_KEYWORDS = {"and": Kind.AND, "or": Kind.OR}
_SIMPLE = {"op": Kind.OP, "lparen": Kind.LPAREN, "rparen": Kind.RPAREN}


_JOINERS = re.compile(r"\s+(and|or)\s+", re.IGNORECASE)


def tokenize(text: str) -> list[Token]:
    """Split a condition into tokens, ending with one END token. Raises RuleSyntaxError with a column."""
    # TRAP: split on the words and/or first, then scan each piece. A quoted value containing " and "
    # is cut in half.
    tokens: list[Token] = []
    start = 0
    for m in _JOINERS.finditer(text):
        tokens.extend(_scan(text, start, m.start()))
        tokens.append(Token(_KEYWORDS[m.group(1).lower()], m.group(1), m.start(1) + 1))
        start = m.end()
    tokens.extend(_scan(text, start, len(text)))
    tokens.append(Token(Kind.END, "", len(text) + 1))
    return tokens


def _scan(text: str, pos: int, stop: int) -> list[Token]:
    tokens: list[Token] = []
    text = text[:stop]
    while pos < len(text):
        m = _SCANNER.match(text, pos)
        column = pos + 1
        if m is None:
            if text[pos] == '"':
                raise RuleSyntaxError("unterminated string (or a backslash other than \\\" or \\\\)", column=column)
            raise RuleSyntaxError(f"unexpected character {text[pos]!r}", column=column)
        kind, lexeme = m.lastgroup, m.group()
        pos = m.end()
        if kind == "space":
            continue
        if kind == "string":
            value = re.sub(r"\\(.)", r"\1", lexeme[1:-1])
            tokens.append(Token(Kind.STRING, value, column))
        elif kind == "number":
            if not _NUMBER.fullmatch(lexeme):
                raise RuleSyntaxError(f"malformed number {lexeme!r}", column=column)
            tokens.append(Token(Kind.NUMBER, lexeme, column))
        elif kind == "word":
            tokens.append(Token(_KEYWORDS.get(lexeme.lower(), Kind.FIELD), lexeme, column))
        else:
            tokens.append(Token(_SIMPLE[kind], lexeme, column))
    return tokens
