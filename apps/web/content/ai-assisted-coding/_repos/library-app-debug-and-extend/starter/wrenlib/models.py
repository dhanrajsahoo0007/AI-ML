"""Plain records for the catalogue. The store builds them; nothing in here reads files."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date


@dataclass(frozen=True)
class Branch:
    id: str
    name: str
    public: bool  # False for staff-only stores such as the Reserve Vault


@dataclass(frozen=True)
class Book:
    """One catalogue record. Each format of a title is its own record, as in the library system."""

    id: str
    title: str
    author: str
    genre: str
    format: str
    year: int


@dataclass(frozen=True)
class Copy:
    """One physical item, on a shelf at one branch."""

    id: str
    book_id: str
    branch_id: str


@dataclass(frozen=True)
class Loan:
    id: str
    copy_id: str
    patron: str
    out: date
    due: date
    returned: date | None = None

    @property
    def is_open(self) -> bool:
        return self.returned is None

    def is_overdue(self, today: date) -> bool:
        # LIB-158 (October): a copy due today is not overdue until tomorrow. This used to be <=.
        return self.is_open and self.due < today

    def days_overdue(self, today: date) -> int:
        return (today - self.due).days if self.is_overdue(today) else 0


@dataclass
class BookRow:
    """One row of the book table: a title and its copy counts for the branches in view."""

    book: Book
    copies: int
    available: int
    on_loan: int
    overdue: int
