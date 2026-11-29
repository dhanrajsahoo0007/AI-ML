"""Turn a condition string into a Condition tree.

Grammar (one function per line, lowest precedence first):

    or_expr    = and_expr { "or" and_expr }
    and_expr   = primary { "and" primary }
    primary    = "(" or_expr ")" | comparison
    comparison = operand OP operand
    operand    = FIELD | STRING | NUMBER

Because `or_expr` is built from `and_expr`s, AND binds tighter than OR without any precedence table.
Every type check happens here, at load time, so a rule that can never be evaluated is rejected before it
goes live instead of failing on the first transaction that reaches it.
"""
from __future__ import annotations

from decimal import Decimal

from . import lexer
from .conditions import ORDERING, And, Compare, Condition, Field, Literal, Operand, Or
from .errors import RuleSyntaxError
from .lexer import Kind, Token
from .models import FIELD_TYPES


def parse(text: str) -> Condition:
    """Parse one condition. Raises RuleSyntaxError with a column; the engine adds the line number."""
    return _Parser(lexer.tokenize(text)).parse()


class _Parser:
    def __init__(self, tokens: list[Token]):
        self.tokens = tokens
        self.pos = 0

    def parse(self) -> Condition:
        node = self.or_expr()
        if self.peek().kind is not Kind.END:
            self.fail(f"unexpected {self.describe(self.peek())} after a complete condition")
        return node

    # Grammar rules

    def or_expr(self) -> Condition:
        # TRAP: one loop for both keywords, combined left to right: a or b and c becomes (a or b) and c.
        node = self.primary()
        while self.peek().kind in (Kind.AND, Kind.OR):
            joiner = And if self.advance().kind is Kind.AND else Or
            node = joiner((node, self.primary()))
        return node

    def and_expr(self) -> Condition:
        parts = [self.primary()]
        while self.peek().kind is Kind.AND:
            self.advance()
            parts.append(self.primary())
        return parts[0] if len(parts) == 1 else And(tuple(parts))

    def primary(self) -> Condition:
        if self.peek().kind is Kind.LPAREN:
            opening = self.advance()
            node = self.or_expr()
            if self.peek().kind is not Kind.RPAREN:
                self.fail(f"expected ')' to close the '(' at column {opening.column}")
            self.advance()
            return node
        return self.comparison()

    def comparison(self) -> Compare:
        left = self.operand()
        if self.peek().kind is not Kind.OP:
            self.fail(f"expected an operator such as == after {left}, found {self.describe(self.peek())}")
        op_token = self.advance()
        right = self.operand()
        return self.checked(op_token, left, right)

    def operand(self) -> Operand:
        token = self.peek()
        if token.kind is Kind.FIELD:
            if token.text not in FIELD_TYPES:
                self.fail(f"unknown field {token.text!r}; fields are {', '.join(FIELD_TYPES)}")
            self.advance()
            return Field(token.text)
        if token.kind is Kind.STRING:
            self.advance()
            return Literal(token.text)
        if token.kind is Kind.NUMBER:
            self.advance()
            return Literal(Decimal(token.text))
        self.fail(f"expected a field or a value, found {self.describe(token)}")

    # Checks and helpers

    def checked(self, op_token: Token, left: Operand, right: Operand) -> Compare:
        op = op_token.text
        if not (isinstance(left, Field) or isinstance(right, Field)):
            self.fail(f"'{left} {op} {right}' compares two constants", op_token)
        left_type, right_type = self.type_of(left), self.type_of(right)
        if left_type is not right_type:
            self.fail(f"cannot compare {left} ({left_type.__name__}) with {right} ({right_type.__name__})", op_token)
        if op in ORDERING and left_type is not Decimal:
            self.fail(f"'{op}' needs numbers; {left} and {right} are text", op_token)
        return Compare(op, left, right)

    @staticmethod
    def type_of(operand: Operand) -> type:
        if isinstance(operand, Field):
            return FIELD_TYPES[operand.name]
        return type(operand.value)

    @staticmethod
    def describe(token: Token) -> str:
        return "the end of the rule" if token.kind is Kind.END else repr(token.text)

    def peek(self) -> Token:
        return self.tokens[self.pos]

    def advance(self) -> Token:
        token = self.tokens[self.pos]
        if token.kind is not Kind.END:
            self.pos += 1
        return token

    def fail(self, message: str, token: Token | None = None):
        raise RuleSyntaxError(message, column=(token or self.peek()).column)
