"""The query layer: turns the catalogue into rows for the book table and lines for the detail page."""
from __future__ import annotations

from datetime import date

from .models import BookRow
from .textutil import fold


def visible_rows(catalog, today: date, branch: str | None = None) -> list[BookRow]:
    """One row per title with at least one copy at a public branch, in table order.

    With `branch`, only that branch's copies count, and titles it does not hold drop out. Copies in a
    staff-only branch (the Reserve Vault) never count anywhere: patrons cannot borrow them, and the front
    end must not show that they exist.
    """
    in_view = catalog.public_branch_ids()
    if branch is not None:
        in_view &= {branch}
    rows = []
    for book in catalog.books:
        copies = [c for c in catalog.copies_of(book.id) if c.branch_id in in_view]
        if not copies:
            continue
        on_loan = overdue = 0
        for copy in copies:
            loan = catalog.open_loan(copy.id)
            if loan is None:
                continue
            on_loan += 1
            if loan.due < today:
                overdue += 1
        rows.append(BookRow(book=book, copies=len(copies), available=len(copies) - on_loan,
                            on_loan=on_loan, overdue=overdue))
    rows.sort(key=table_order)
    return rows


def table_order(row: BookRow):
    """Title ignoring case and accents, then id, so the formats of one title keep a fixed order."""
    return (fold(row.book.title), row.book.id)


def paginate(rows: list, page: int, page_size: int) -> list:
    """Page `page` (counting from 1) of `rows`. A page past the end is empty, not an error."""
    start = (page - 1) * page_size
    return rows[start:start + page_size]


def copy_lines(catalog, book_id: str, today: date) -> list[dict]:
    """One line per copy of a title for the detail page, public branches only."""
    public = catalog.public_branch_ids()
    lines = []
    for copy in sorted(catalog.copies_of(book_id), key=lambda c: c.id):
        if copy.branch_id not in public:
            continue
        loan = catalog.open_loan(copy.id)
        if loan is None:
            status, due = "available", None
        elif loan.due < today:
            status, due = "overdue", loan.due.isoformat()
        else:
            status, due = "on_loan", loan.due.isoformat()
        lines.append({"id": copy.id, "branch": copy.branch_id, "status": status, "due": due})
    return lines


def patron_loans(catalog, patron: str, today: date) -> list[dict]:
    """What a patron has out right now, soonest due first, for the issue desk."""
    public = catalog.public_branch_ids()
    lines = []
    for loan in catalog.open_loans():
        if loan.patron != patron:
            continue
        copy = catalog.copy(loan.copy_id)
        if copy.branch_id not in public:
            continue
        lines.append({
            "loan": loan.id,
            "copy": copy.id,
            "book": copy.book_id,
            "title": catalog.book(copy.book_id).title,
            "branch": copy.branch_id,
            "due": loan.due.isoformat(),
            "overdue": loan.due < today,
        })
    lines.sort(key=lambda line: (line["due"], line["loan"]))
    return lines


def loan_history(catalog, book_id: str, limit: int) -> list[dict]:
    """The latest loans of a title's public copies, newest first."""
    public = catalog.public_branch_ids()
    copy_ids = {c.id for c in catalog.copies_of(book_id) if c.branch_id in public}
    loans = sorted((loan for loan in catalog.loans if loan.copy_id in copy_ids),
                   key=lambda loan: (loan.out, loan.id), reverse=True)
    return [
        {
            "loan": loan.id,
            "copy": loan.copy_id,
            "patron": loan.patron,
            "out": loan.out.isoformat(),
            "due": loan.due.isoformat(),
            "returned": loan.returned.isoformat() if loan.returned else None,
        }
        for loan in loans[:limit]
    ]


def search_titles(catalog, text: str) -> list:
    """Books whose title contains `text`.

    Written for the lobby kiosk, which was switched off in 2025. Nothing calls it now.
    """
    return [book for book in catalog.books if text in book.title]
