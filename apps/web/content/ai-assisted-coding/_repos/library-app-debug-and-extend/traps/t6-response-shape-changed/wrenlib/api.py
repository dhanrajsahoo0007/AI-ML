"""Handlers, one function per route. Each takes the app and a request dict and returns a response dict."""
from __future__ import annotations

from . import config, metrics, search, service
from .web import ParamError, bad_param, branch_param, int_param, not_found, ok


def book_item(row) -> dict:
    """One row of the book table, as the front end reads it."""
    book = row.book
    return {
        "id": book.id,
        "title": book.title,
        "author": book.author,
        "genre": book.genre,
        "format": book.format,
        "year": book.year,
        "copies": row.copies,
        "available": row.available,
    }


def list_books(app, request: dict) -> dict:
    """GET /books: one page of the book table and the summary line above it.

    The order is the contract (LIB-212): scope and filter, then count, then cut the page. `total` and the
    summary describe every matching title, never only the page on screen.
    """
    query = request.get("query") or {}
    try:
        page = int_param(query, "page", default=1, minimum=1)
        page_size = int_param(query, "page_size", default=config.DEFAULT_PAGE_SIZE,
                              minimum=1, maximum=config.MAX_PAGE_SIZE)
        branch = branch_param(query, app.catalog)
        criteria = search.parse_criteria(query)
    except ParamError as exc:
        return bad_param(exc)

    rows = service.visible_rows(app.catalog, app.today, branch=branch.id if branch else None)
    rows = [row for row in rows if criteria.matches(row)]

    summary = metrics.header_counts(rows)
    summary["overdue"] = sum(row.overdue for row in rows)  # LIB-171, over every matching row
    # Keep the network-wide numbers too, so nothing that relied on them breaks.
    everything = service.visible_rows(app.catalog, app.today)
    overall = metrics.header_counts(everything)
    overall["overdue"] = sum(row.overdue for row in everything)
    page_rows = service.paginate(rows, page, page_size)
    return ok({
        "items": [book_item(row) for row in page_rows],
        "page": page,
        "page_size": page_size,
        "total": len(rows),
        "summary": {"filtered": summary, "overall": overall},
    })


def get_book(app, request: dict, book_id: str) -> dict:
    """GET /books/<id>: one title and where each of its copies is."""
    book = app.catalog.book(book_id)
    lines = service.copy_lines(app.catalog, book_id, app.today) if book else []
    if not lines:
        # Unknown, or held only in the Reserve Vault: either way it does not exist for the front end.
        return not_found(f"no book {book_id}")
    return ok({
        "id": book.id,
        "title": book.title,
        "author": book.author,
        "genre": book.genre,
        "format": book.format,
        "year": book.year,
        "copies": lines,
    })


def book_loans(app, request: dict, book_id: str) -> dict:
    """GET /books/<id>/loans?limit=N: the latest loans of a title, newest first."""
    query = request.get("query") or {}
    try:
        limit = int_param(query, "limit", default=10, minimum=1, maximum=50)
    except ParamError as exc:
        return bad_param(exc)
    if not service.copy_lines(app.catalog, book_id, app.today):
        return not_found(f"no book {book_id}")
    return ok({"book": book_id, "items": service.loan_history(app.catalog, book_id, limit)})


def patron_loans(app, request: dict, patron_id: str) -> dict:
    """GET /patrons/<id>/loans: what a patron has out, for the issue desk."""
    lines = service.patron_loans(app.catalog, patron_id, app.today)
    return ok({"patron": patron_id, "items": lines, "overdue": sum(1 for line in lines if line["overdue"])})


def list_branches(app, request: dict) -> dict:
    """GET /branches: the options for the branch picker. Public branches only."""
    return ok({"items": [{"id": b.id, "name": b.name} for b in app.catalog.branches if b.public]})


def branch_report(app, request: dict) -> dict:
    """GET /reports/branches: the branch managers' numbers for the whole network."""
    return ok(metrics.branch_report(app.catalog, app.today))


def genre_report(app, request: dict) -> dict:
    """GET /reports/genres: titles and copies per genre."""
    return ok(metrics.genre_report(app.catalog))


def overdue_report(app, request: dict) -> dict:
    """GET /reports/overdue: the list the overdue-letters run works from."""
    return ok(metrics.overdue_report(app.catalog, app.today))


def health(app, request: dict) -> dict:
    """GET /health: for the load balancer."""
    return ok({"status": "ok", "today": app.today.isoformat(), **app.catalog.stats()})
