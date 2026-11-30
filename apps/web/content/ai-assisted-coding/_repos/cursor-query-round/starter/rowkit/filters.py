"""One where() condition: field, operator, value."""
from __future__ import annotations

import operator
from dataclasses import dataclass

from rowkit.errors import QueryError

OPERATORS = {
    "==": operator.eq,
    "!=": operator.ne,
    "<": operator.lt,
    "<=": operator.le,
    ">": operator.gt,
    ">=": operator.ge,
    "in": lambda left, right: left in right,
}


@dataclass(frozen=True)
class Filter:
    field: str
    op: str
    value: object

    @classmethod
    def make(cls, columns, field: str, op: str, value) -> "Filter":
        """Check a condition against the table's columns before any row is read."""
        if field not in columns:
            raise QueryError(f"unknown field {field!r}")
        if op not in OPERATORS:
            raise QueryError(f"unknown operator {op!r}; use one of {sorted(OPERATORS)}")
        if op == "in":
            if not isinstance(value, (list, tuple, set, frozenset)):
                raise QueryError("'in' needs a list, tuple or set of values")
            value = tuple(value)
        if isinstance(value, float):
            raise QueryError("compare money with Decimal, not float")
        return cls(field, op, value)

    def matches(self, row: dict) -> bool:
        try:
            return bool(OPERATORS[self.op](row[self.field], self.value))
        except TypeError:
            return False   # a str field compared with a number: never a match

    def describe(self) -> list:
        return [self.field, self.op, list(self.value) if self.op == "in" else self.value]
