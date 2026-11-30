"""Numbers: the line above the book table, and the reports branch managers read."""
from __future__ import annotations

from datetime import date

COUNT_KEYS = ("copies", "available", "on_loan", "overdue")


def header_counts(rows, q=None, genre=None, format=None) -> dict:
    """Titles, copies, available and on-loan counts over `rows`, for the line above the book table.

    LIB-212: the numbers must follow the table's filters, so apply them here too. The list handler adds
    `overdue` (LIB-171).
    """
    rows = [row for row in rows if _shown(row, q, genre, format)]
    copies = sum(row.copies for row in rows)
    on_loan = sum(row.on_loan for row in rows)
    return {
        "titles": len(rows),
        "copies": copies,
        "available": copies - on_loan,
        "on_loan": on_loan,
    }


def _shown(row, q, genre, format) -> bool:
    """The table's filters, for the summary: genre, format, then every word of q in title or author."""
    book = row.book
    if genre and book.genre != genre:
        return False
    if format and book.format != format:
        return False
    text = (book.title + " " + book.author).lower()
    return all(word in text for word in (q or "").lower().split())


def branch_report(catalog, today: date) -> dict:
    """Copies, availability and overdue loans per public branch, and for the whole network.

    These are network facts for branch managers. They do not follow the book table's filters.
    """
    per_branch = {}
    for branch in catalog.branches:
        if branch.public:
            per_branch[branch.id] = {"branch": branch.id, "name": branch.name, **{key: 0 for key in COUNT_KEYS}}
    for copy in catalog.copies:
        line = per_branch.get(copy.branch_id)
        if line is None:
            continue  # a staff-only branch
        line["copies"] += 1
        loan = catalog.open_loan(copy.id)
        if loan is None:
            line["available"] += 1
            continue
        line["on_loan"] += 1
        if loan.is_overdue(today):
            line["overdue"] += 1
    items = [per_branch[key] for key in sorted(per_branch)]
    network = {key: sum(item[key] for item in items) for key in COUNT_KEYS}
    return {"items": items, "network": network}


def genre_report(catalog) -> dict:
    """Titles and copies per genre at public branches, for the collection team's buying plan."""
    public = catalog.public_branch_ids()
    lines = {}
    for book in catalog.books:
        held = [c for c in catalog.copies_of(book.id) if c.branch_id in public]
        if not held:
            continue
        line = lines.setdefault(book.genre, {"genre": book.genre, "titles": 0, "copies": 0})
        line["titles"] += 1
        line["copies"] += len(held)
    return {"items": [lines[genre] for genre in sorted(lines)]}


def overdue_report(catalog, today: date) -> dict:
    """Every overdue loan at a public branch, oldest due date first, for the overdue-letters run."""
    public = catalog.public_branch_ids()
    copies = {copy.id: copy for copy in catalog.copies}
    items = []
    for loan in catalog.open_loans():
        copy = copies[loan.copy_id]
        if copy.branch_id not in public or not loan.is_overdue(today):
            continue
        book = catalog.book(copy.book_id)
        items.append({
            "loan": loan.id,
            "copy": copy.id,
            "book": book.id,
            "title": book.title,
            "branch": copy.branch_id,
            "patron": loan.patron,
            "due": loan.due.isoformat(),
            "days_overdue": loan.days_overdue(today),
        })
    items.sort(key=lambda item: (item["due"], item["loan"]))
    return {"items": items, "total": len(items)}
