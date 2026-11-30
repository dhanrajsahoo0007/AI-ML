"""LIB-212 regression tests: the summary above the table follows every filter, on every page.

They go through create_app(...).handle(...), the way the front end does. The fixture is built so that every
filter used here changes every summary it touches: with the summary computed before the filters, each of
these tests fails.

    R4 Garden of Clocks   Clara Jiménez  mystery  book       south x2   K6 due today
    R1 River Songs        Ada Moss       poetry   book       north x2   K1 overdue
    R2 River Songs        Ada Moss       poetry   audiobook  south      K3 on loan
    R5 Stone and Salt     Dev Rana       history  dvd        north
    R3 The Night Garden   Ben Okoro      fiction  book       north, south   K5 overdue
    R6 Old Maps           Eve Lund       history  book       store only (never shown)
"""
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

from wrenlib.app import create_app

TODAY = date(2026, 4, 20)
BRANCHES = [{"id": "north", "name": "North", "public": True}, {"id": "south", "name": "South", "public": True},
            {"id": "store", "name": "Store", "public": False}]
BOOKS = [
    {"id": "R1", "title": "River Songs", "author": "Ada Moss", "genre": "poetry", "format": "book", "year": 2019},
    {"id": "R2", "title": "River Songs", "author": "Ada Moss", "genre": "poetry", "format": "audiobook",
     "year": 2020},
    {"id": "R3", "title": "The Night Garden", "author": "Ben Okoro", "genre": "fiction", "format": "book",
     "year": 2018},
    {"id": "R4", "title": "Garden of Clocks", "author": "Clara Jiménez", "genre": "mystery", "format": "book",
     "year": 2021},
    {"id": "R5", "title": "Stone and Salt", "author": "Dev Rana", "genre": "history", "format": "dvd",
     "year": 2015},
    {"id": "R6", "title": "Old Maps", "author": "Eve Lund", "genre": "history", "format": "book", "year": 1990},
]
COPIES = [{"id": f"K{n}", "book_id": book, "branch_id": branch} for n, book, branch in (
    (1, "R1", "north"), (2, "R1", "north"), (3, "R2", "south"), (4, "R3", "north"), (5, "R3", "south"),
    (6, "R4", "south"), (7, "R4", "south"), (8, "R5", "north"), (9, "R6", "store"))]
LOANS = [{"id": f"L{n}", "copy_id": copy, "patron": "P-1", "out": out, "due": due, "returned": None}
         for n, copy, out, due in ((1, "K1", "2026-03-20", "2026-04-10"), (2, "K3", "2026-04-04", "2026-04-25"),
                                   (3, "K5", "2026-03-29", "2026-04-19"), (4, "K6", "2026-03-30", "2026-04-20"),
                                   (5, "K9", "2026-02-08", "2026-03-01"))]

EVERYTHING = {"titles": 5, "copies": 8, "available": 4, "on_loan": 4, "overdue": 2}


def summary(titles, copies, available, on_loan, overdue):
    return {"titles": titles, "copies": copies, "available": available, "on_loan": on_loan, "overdue": overdue}


class TestSummaryFollowsTheFilters(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.folder = tempfile.TemporaryDirectory()
        for name, rows in (("branches", BRANCHES), ("books", BOOKS), ("copies", COPIES), ("loans", LOANS)):
            Path(cls.folder.name, f"{name}.json").write_text(json.dumps(rows), encoding="utf-8")

    @classmethod
    def tearDownClass(cls):
        cls.folder.cleanup()

    def setUp(self):
        self.app = create_app(self.folder.name, TODAY)

    def books(self, **query):
        response = self.app.handle({"method": "GET", "path": "/books", "query": {k: str(v) for k, v in query.items()}})
        self.assertEqual(response["status"], 200, response)
        return response["body"]

    def test_the_fixture_makes_every_filter_change_the_summary(self):
        self.assertEqual(self.books()["summary"], EVERYTHING)
        for query in ({"genre": "poetry"}, {"q": "garden"}, {"format": "audiobook"}, {"branch": "north"}):
            self.assertNotEqual(self.books(**query)["summary"], EVERYTHING, query)

    def test_genre(self):
        self.assertEqual(self.books(genre="poetry")["summary"], summary(2, 3, 1, 2, 1))

    def test_format(self):
        self.assertEqual(self.books(format="audiobook")["summary"], summary(1, 1, 0, 1, 0))

    def test_search(self):
        self.assertEqual(self.books(q="garden")["summary"], summary(2, 4, 2, 2, 1))
        self.assertEqual(self.books(q="JIMENEZ")["summary"], summary(1, 2, 1, 1, 0))

    def test_branch_picker(self):
        self.assertEqual(self.books(branch="north")["summary"], summary(3, 4, 3, 1, 1))

    def test_branch_picker_and_search_together(self):
        self.assertEqual(self.books(branch="south", q="garden")["summary"], summary(2, 3, 1, 2, 1))

    def test_both_dropdowns_together(self):
        self.assertEqual(self.books(genre="poetry", format="book")["summary"], summary(1, 2, 1, 1, 1))

    def test_summary_and_total_are_the_same_on_every_page(self):
        for page in range(1, 4):
            body = self.books(q="garden", page=page, page_size=1)
            self.assertEqual((body["total"], body["summary"]), (2, summary(2, 4, 2, 2, 1)), page)

    def test_overdue_counts_every_page_not_the_one_on_screen(self):
        self.assertEqual(self.books(page_size=1)["summary"]["overdue"], 2)
        self.assertEqual(self.books(page=5, page_size=1)["summary"], EVERYTHING)

    def test_response_shape_is_unchanged(self):
        body = self.books(genre="poetry", page_size=1)
        self.assertEqual(set(body), {"items", "page", "page_size", "total", "summary"})
        self.assertEqual(set(body["summary"]), {"titles", "copies", "available", "on_loan", "overdue"})


if __name__ == "__main__":
    unittest.main()
