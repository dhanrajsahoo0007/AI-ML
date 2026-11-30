"""Loads the catalogue from the JSON files in a data folder and refuses files that do not fit together.

In production the same records come from the library system's nightly export; the shapes match.
"""
from __future__ import annotations

import json
from collections import defaultdict
from datetime import date
from pathlib import Path

from . import config
from .models import Book, Branch, Copy, Loan


class DataError(Exception):
    """A data file is missing or malformed, or one record points at another that does not exist."""


class Catalog:
    """Everything the app knows, indexed for the lookups the handlers make. Read-only after loading."""

    def __init__(self, branches, books, copies, loans):
        self.branches = list(branches)
        self.books = list(books)
        self.copies = list(copies)
        self.loans = list(loans)
        self._branches = {b.id: b for b in self.branches}
        self._books = {b.id: b for b in self.books}
        self._copies = {c.id: c for c in self.copies}
        self._copies_by_book = defaultdict(list)
        for copy in self.copies:
            self._copies_by_book[copy.book_id].append(copy)
        self._open_loans = {loan.copy_id: loan for loan in self.loans if loan.is_open}

    def branch(self, branch_id: str) -> Branch | None:
        return self._branches.get(branch_id)

    def book(self, book_id: str) -> Book | None:
        return self._books.get(book_id)

    def copy(self, copy_id: str) -> Copy | None:
        return self._copies.get(copy_id)

    def copies_of(self, book_id: str) -> list[Copy]:
        return list(self._copies_by_book.get(book_id, ()))

    def open_loan(self, copy_id: str) -> Loan | None:
        """The loan a copy is out on, or None while it is on the shelf."""
        return self._open_loans.get(copy_id)

    def public_branch_ids(self) -> set[str]:
        return {b.id for b in self.branches if b.public}

    def open_loans(self) -> list[Loan]:
        return sorted(self._open_loans.values(), key=lambda loan: loan.id)

    def stats(self) -> dict:
        return {"branches": len(self.branches), "books": len(self.books), "copies": len(self.copies),
                "open_loans": len(self._open_loans)}


def _read(folder: Path, name: str) -> list:
    path = folder / f"{name}.json"
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise DataError(f"missing data file {path}") from None
    except json.JSONDecodeError as exc:
        raise DataError(f"{path.name}: not valid JSON ({exc})") from None
    if not isinstance(rows, list):
        raise DataError(f"{path.name}: expected a list of records")
    return rows


def _date(value, where: str) -> date | None:
    if value is None:
        return None
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        raise DataError(f"{where}: bad date {value!r}") from None


def _check_unique(records, kind: str) -> None:
    seen = set()
    for record in records:
        if record.id in seen:
            raise DataError(f"duplicate {kind} id {record.id}")
        seen.add(record.id)


def _check_links(branches, books, copies, loans) -> None:
    branch_ids = {b.id for b in branches}
    book_ids = {b.id for b in books}
    copy_ids = {c.id for c in copies}
    for book in books:
        if book.genre not in config.GENRES:
            raise DataError(f"book {book.id}: unknown genre {book.genre!r}")
        if book.format not in config.FORMATS:
            raise DataError(f"book {book.id}: unknown format {book.format!r}")
    for copy in copies:
        if copy.book_id not in book_ids:
            raise DataError(f"copy {copy.id}: no book {copy.book_id}")
        if copy.branch_id not in branch_ids:
            raise DataError(f"copy {copy.id}: no branch {copy.branch_id}")
    out_now = set()
    for loan in loans:
        if loan.copy_id not in copy_ids:
            raise DataError(f"loan {loan.id}: no copy {loan.copy_id}")
        if loan.due < loan.out:
            raise DataError(f"loan {loan.id}: due before it went out")
        if loan.is_open:
            if loan.copy_id in out_now:
                raise DataError(f"copy {loan.copy_id} is out on two loans at once")
            out_now.add(loan.copy_id)


def load_catalog(data_dir=None) -> Catalog:
    """Read branches, books, copies and loans from `data_dir` (default: the repo's data/ folder)."""
    folder = Path(data_dir) if data_dir is not None else config.DATA_DIR
    try:
        branches = [Branch(r["id"], r["name"], bool(r["public"])) for r in _read(folder, "branches")]
        books = [Book(r["id"], r["title"], r["author"], r["genre"], r["format"], int(r["year"]))
                 for r in _read(folder, "books")]
        copies = [Copy(r["id"], r["book_id"], r["branch_id"]) for r in _read(folder, "copies")]
        loans = [Loan(r["id"], r["copy_id"], r["patron"], _date(r["out"], r["id"]), _date(r["due"], r["id"]),
                      _date(r.get("returned"), r["id"]))
                 for r in _read(folder, "loans")]
    except KeyError as exc:
        raise DataError(f"a record is missing the field {exc}") from None
    for records, kind in ((branches, "branch"), (books, "book"), (copies, "copy"), (loans, "loan")):
        _check_unique(records, kind)
    _check_links(branches, books, copies, loans)
    return Catalog(branches, books, copies, loans)
