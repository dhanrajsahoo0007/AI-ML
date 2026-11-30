"""The app object: a loaded catalogue, a clock and a route table. No web framework and no network.

The production server wraps Library.handle; it turns each HTTP request into a request dict:

    {"method": "GET", "path": "/books", "query": {"page": "2", "branch": "elm"}}
"""
from __future__ import annotations

import re
from datetime import date

from . import api
from .store import load_catalog
from .web import not_found

_ID = r"[A-Za-z0-9-]+"

ROUTES = [
    ("GET", re.compile(r"/books"), api.list_books),
    ("GET", re.compile(rf"/books/(?P<book_id>{_ID})"), api.get_book),
    ("GET", re.compile(rf"/books/(?P<book_id>{_ID})/loans"), api.book_loans),
    ("GET", re.compile(rf"/patrons/(?P<patron_id>{_ID})/loans"), api.patron_loans),
    ("GET", re.compile(r"/branches"), api.list_branches),
    ("GET", re.compile(r"/reports/branches"), api.branch_report),
    ("GET", re.compile(r"/reports/genres"), api.genre_report),
    ("GET", re.compile(r"/reports/overdue"), api.overdue_report),
    ("GET", re.compile(r"/health"), api.health),
]


class Library:
    """One running instance of the backend. Read-only: every route is a GET."""

    def __init__(self, catalog, today: date):
        self.catalog = catalog
        self.today = today
        self.served = []  # (method, path, status) per request, for the access log

    def handle(self, request: dict) -> dict:
        """Route a request dict to its handler and return the handler's response dict."""
        method = str(request.get("method") or "GET").upper()
        path = str(request.get("path") or "/")
        if len(path) > 1:
            path = path.rstrip("/")
        response = not_found(f"no route for {method} {path}")
        for verb, pattern, handler in ROUTES:
            match = pattern.fullmatch(path)
            if match and verb == method:
                response = handler(self, request, **match.groupdict())
                break
        self.served.append((method, path, response["status"]))
        return response


def create_app(data_dir=None, today: date | None = None) -> Library:
    """Load the catalogue from `data_dir` (default: the repo's data/ folder) and build the app.

    `today` is the app's only clock. The server passes the real date; tests pass a fixed one.
    """
    return Library(load_catalog(data_dir), today or date.today())
