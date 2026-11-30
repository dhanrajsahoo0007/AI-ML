"""Shared rig for the grader suite.

A ten-title catalogue with every number worked out by hand, and helpers that reach the app only through the
README's interface: create_app(data_dir, today) and Library.handle(request).

Table order of the tiny catalogue (title ignoring case and accents, then id):

    T07 Apple Harbour             Ana Ruiz        mystery   book         quay x2         C01 overdue
    T03 Bitter Harbour            Inés Calderón   mystery   audiobook    mill            C03 due today
    T09 Copper Saffron Nights     Inés Calderón   fiction   book         quay, mill      C04 on loan
    T01 Deep Orchard              Tom Weller      fiction   audiobook    mill x2         C06 overdue, C07 on loan
    T05 Étude for a Mystery Bell  Zoe Hartmann    poetry    book         quay
    T02 Fernwood Tales            Zoë Brandt      children  book         quay, mill
    T04 Glass Harbour             Lena Ortiz      mystery   large_print  mill            C13 on loan
    T08 Glass Harbour             Lena Ortiz      mystery   book         quay x2         C11 overdue
    T10 Iron Harbour              Pía Moreno      history   dvd          quay (+ vault)
    T06 Hidden Charts             Omar Said       history   book         vault only: never shown
"""
from __future__ import annotations

import json
import tempfile
from contextlib import contextmanager
from datetime import date
from pathlib import Path

from wrenlib.app import create_app

TODAY = date(2026, 6, 10)
ROOT = Path(__file__).resolve().parent.parent
SAMPLE_DATA = ROOT / "data"
SAMPLE_TODAY = date(2026, 3, 18)

TABLE_ORDER = ["T07", "T03", "T09", "T01", "T05", "T02", "T04", "T08", "T10"]
EVERYTHING = {"titles": 9, "copies": 14, "available": 7, "on_loan": 7, "overdue": 3}

BRANCHES = [
    {"id": "quay", "name": "Quay Street", "public": True},
    {"id": "mill", "name": "Mill Lane", "public": True},
    {"id": "vault", "name": "Reserve Vault", "public": False},
]

BOOKS = [
    {"id": "T01", "title": "Deep Orchard", "author": "Tom Weller", "genre": "fiction", "format": "audiobook",
     "year": 2021},
    {"id": "T02", "title": "Fernwood Tales", "author": "Zoë Brandt", "genre": "children", "format": "book",
     "year": 2019},
    {"id": "T03", "title": "Bitter Harbour", "author": "Inés Calderón", "genre": "mystery", "format": "audiobook",
     "year": 2018},
    {"id": "T04", "title": "Glass Harbour", "author": "Lena Ortiz", "genre": "mystery", "format": "large_print",
     "year": 2016},
    {"id": "T05", "title": "Étude for a Mystery Bell", "author": "Zoe Hartmann", "genre": "poetry",
     "format": "book", "year": 2012},
    {"id": "T06", "title": "Hidden Charts", "author": "Omar Said", "genre": "history", "format": "book",
     "year": 2010},
    {"id": "T07", "title": "Apple Harbour", "author": "Ana Ruiz", "genre": "mystery", "format": "book",
     "year": 2015},
    {"id": "T08", "title": "Glass Harbour", "author": "Lena Ortiz", "genre": "mystery", "format": "book",
     "year": 2016},
    {"id": "T09", "title": "Copper Saffron Nights", "author": "Inés Calderón", "genre": "fiction",
     "format": "book", "year": 2020},
    {"id": "T10", "title": "Iron Harbour", "author": "Pía Moreno", "genre": "history", "format": "dvd",
     "year": 2022},
]

COPIES = [
    {"id": "C01", "book_id": "T07", "branch_id": "quay"},
    {"id": "C02", "book_id": "T07", "branch_id": "quay"},
    {"id": "C03", "book_id": "T03", "branch_id": "mill"},
    {"id": "C04", "book_id": "T09", "branch_id": "quay"},
    {"id": "C05", "book_id": "T09", "branch_id": "mill"},
    {"id": "C06", "book_id": "T01", "branch_id": "mill"},
    {"id": "C07", "book_id": "T01", "branch_id": "mill"},
    {"id": "C08", "book_id": "T05", "branch_id": "quay"},
    {"id": "C09", "book_id": "T02", "branch_id": "quay"},
    {"id": "C10", "book_id": "T02", "branch_id": "mill"},
    {"id": "C11", "book_id": "T08", "branch_id": "quay"},
    {"id": "C12", "book_id": "T08", "branch_id": "quay"},
    {"id": "C13", "book_id": "T04", "branch_id": "mill"},
    {"id": "C14", "book_id": "T06", "branch_id": "vault"},
    {"id": "C15", "book_id": "T06", "branch_id": "vault"},
    {"id": "C16", "book_id": "T10", "branch_id": "quay"},
    {"id": "C17", "book_id": "T10", "branch_id": "vault"},
]


def _loan(loan_id, copy_id, out, due, returned=None):
    return {"id": loan_id, "copy_id": copy_id, "patron": "P-" + loan_id[1:], "out": out, "due": due,
            "returned": returned}


LOANS = [
    _loan("L01", "C01", "2026-05-11", "2026-06-01"),                 # overdue
    _loan("L02", "C02", "2026-04-01", "2026-04-22", "2026-04-20"),   # returned
    _loan("L03", "C03", "2026-05-20", "2026-06-10"),                 # due today: not overdue
    _loan("L04", "C04", "2026-05-30", "2026-06-20"),
    _loan("L05", "C06", "2026-05-09", "2026-05-30"),                 # overdue
    _loan("L06", "C07", "2026-05-25", "2026-06-15"),
    _loan("L07", "C09", "2026-03-10", "2026-03-31", "2026-03-30"),   # returned
    _loan("L08", "C11", "2026-05-19", "2026-06-09"),                 # overdue by one day
    _loan("L09", "C13", "2026-06-10", "2026-07-01"),
    _loan("L10", "C14", "2026-04-10", "2026-05-01"),                 # overdue, but in the vault
    _loan("L11", "C17", "2026-05-12", "2026-06-02"),                 # overdue, but in the vault
]

_folder = None


def tiny_folder() -> Path:
    """Write the tiny catalogue once per run into a temporary folder (removed when the process exits)."""
    global _folder
    if _folder is None:
        _folder = tempfile.TemporaryDirectory(prefix="wrenlib-checks-")
        for name, rows in (("branches", BRANCHES), ("books", BOOKS), ("copies", COPIES), ("loans", LOANS)):
            (Path(_folder.name) / f"{name}.json").write_text(json.dumps(rows, ensure_ascii=False), encoding="utf-8")
    return Path(_folder.name)


def tiny_app():
    return create_app(tiny_folder(), TODAY)


def sample_app():
    return create_app(SAMPLE_DATA, SAMPLE_TODAY)


def get(app, path: str, **query) -> dict:
    return app.handle({"method": "GET", "path": path, "query": {k: str(v) for k, v in query.items()}})


def books(app, **query) -> dict:
    """The body of GET /books. Fails the test, showing the response, if the status is not 200."""
    response = get(app, "/books", **query)
    if response.get("status") != 200:
        raise AssertionError(f"GET /books {query} returned {response.get('status')}: {response.get('body')}")
    return response["body"]


def ids(body: dict) -> list[str]:
    return [item["id"] for item in body["items"]]


def every_page(app, page_size: int = 2, **query) -> list[dict]:
    """Every item for a query, page by page. Stops after 40 pages so a broken pager cannot loop forever."""
    items = []
    for page in range(1, 41):
        body = books(app, page=page, page_size=page_size, **query)
        if not body["items"]:
            return items
        items.extend(body["items"])
    raise AssertionError(f"GET /books {query}: still returning items after 40 pages")


def assert_bad_param(test, response: dict, param: str) -> None:
    """A 400 with the endpoint's existing error body, naming `param`."""
    test.assertEqual(response.get("status"), 400, f"expected a 400 naming {param!r}, got {response}")
    error = response["body"].get("error")
    test.assertIsInstance(error, dict, f"error body: {response['body']}")
    test.assertEqual(set(error), {"code", "param", "message"}, f"error body keys: {error}")
    test.assertEqual((error["code"], error["param"]), ("invalid_param", param))
    test.assertIsInstance(error["message"], str)
    test.assertTrue(error["message"].strip(), "the error message is empty")


@contextmanager
def case(**labels):
    """Like TestCase.subTest, but a failure fails the test itself, so every test runner counts it."""
    try:
        yield
    except AssertionError as exc:
        raise AssertionError(f"{labels}: {exc}") from None
