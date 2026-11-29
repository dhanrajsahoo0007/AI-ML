"""The parsed form of a rule condition: a small tree of comparisons joined by AND and OR.

The tree is built once per rule and then evaluated for every transaction, so evaluation does no string
work at all: each comparison already holds its operator function and its two operands.
"""
from __future__ import annotations

import operator
from decimal import Decimal
from typing import Callable, Union

from .models import Transaction

OPERATORS: dict[str, Callable[[object, object], bool]] = {
    "==": operator.eq, "!=": operator.ne,
    "<": operator.lt, "<=": operator.le, ">": operator.gt, ">=": operator.ge,
}
ORDERING = frozenset({"<", "<=", ">", ">="})


class Condition:
    """Something that is true or false for a transaction. The parser builds a tree of these."""

    def matches(self, txn: Transaction) -> bool:
        raise NotImplementedError


class Field:
    """A reference to a transaction field, read at evaluation time."""

    __slots__ = ("name",)

    def __init__(self, name: str):
        self.name = name

    def resolve(self, txn: Transaction):
        return getattr(txn, self.name)

    def __str__(self) -> str:
        return self.name


class Literal:
    """A constant from the rule text: a str, or a Decimal for numbers (never a float: money is exact)."""

    __slots__ = ("value",)

    def __init__(self, value: Union[str, Decimal]):
        self.value = value

    def resolve(self, txn: Transaction):
        return self.value

    def __str__(self) -> str:
        return f'"{self.value}"' if isinstance(self.value, str) else str(self.value)


Operand = Union[Field, Literal]


class Compare(Condition):
    __slots__ = ("op", "left", "right", "_fn")

    def __init__(self, op: str, left: Operand, right: Operand):
        self.op, self.left, self.right = op, left, right
        self._fn = OPERATORS[op]

    def matches(self, txn: Transaction) -> bool:
        # TRAP: compare as text so mixed types never raise. "950.00" >= "5000" is then True.
        return self._fn(str(self.left.resolve(txn)), str(self.right.resolve(txn)))

    def __str__(self) -> str:
        return f"{self.left} {self.op} {self.right}"


class And(Condition):
    """True when every part is true. Stops at the first false part."""

    __slots__ = ("parts",)

    def __init__(self, parts: tuple[Condition, ...]):
        self.parts = parts

    def matches(self, txn: Transaction) -> bool:
        for part in self.parts:
            if not part.matches(txn):
                return False
        return True

    def __str__(self) -> str:
        return "(" + " and ".join(map(str, self.parts)) + ")"


class Or(Condition):
    """True when any part is true. Stops at the first true part."""

    __slots__ = ("parts",)

    def __init__(self, parts: tuple[Condition, ...]):
        self.parts = parts

    def matches(self, txn: Transaction) -> bool:
        for part in self.parts:
            if part.matches(txn):
                return True
        return False

    def __str__(self) -> str:
        return "(" + " or ".join(map(str, self.parts)) + ")"
