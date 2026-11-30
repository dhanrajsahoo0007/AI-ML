"""LIB-212 regression tests: the summary above the table follows every filter, on every page.

They go through create_app(...).handle(...), the way the front end does. The fixture holds two books that
match the filters under test, so each test has something to count.

    G1 Garden Poems     Ada Moss  poetry  audiobook  north x2   K1 overdue
    G2 The Garden Wall  Ada Moss  poetry  audiobook  north      K3 on loan
"""
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

from wrenlib.app import create_app

TODAY = date(2026, 4, 20)
BRANCHES = [{"id": "north", "name": "North", "public": True}, {"id": "store", "name": "Store", "public": False}]
BOOKS = [
    {"id": "G1", "title": "Garden Poems", "author": "Ada Moss", "genre": "poetry", "format": "audiobook",
     "year": 2019},
    {"id": "G2", "title": "The Garden Wall", "author": "Ada Moss", "genre": "poetry", "format": "audiobook",
     "year": 2021},
]
COPIES = [{"id": "K1", "book_id": "G1", "branch_id": "north"}, {"id": "K2", "book_id": "G1", "branch_id": "north"},
          {"id": "K3", "book_id": "G2", "branch_id": "north"}]
LOANS = [{"id": "L1", "copy_id": "K1", "patron": "P-1", "out": "2026-03-20", "due": "2026-04-10", "returned": None},
         {"id": "L2", "copy_id": "K3", "patron": "P-2", "out": "2026-04-04", "due": "2026-04-25", "returned": None}]

MATCHING = {"titles": 2, "copies": 3, "available": 1, "on_loan": 2, "overdue": 1}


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

    def test_genre(self):
        self.assertEqual(self.books(genre="poetry")["summary"], MATCHING)

    def test_format(self):
        self.assertEqual(self.books(format="audiobook")["summary"], MATCHING)

    def test_search(self):
        self.assertEqual(self.books(q="garden")["summary"], MATCHING)
        self.assertEqual(self.books(q="MOSS")["summary"], MATCHING)

    def test_branch_picker(self):
        self.assertEqual(self.books(branch="north")["summary"], MATCHING)

    def test_branch_picker_and_search_together(self):
        self.assertEqual(self.books(branch="north", q="garden")["summary"], MATCHING)

    def test_both_dropdowns_together(self):
        self.assertEqual(self.books(genre="poetry", format="audiobook")["summary"], MATCHING)

    def test_summary_and_total_are_the_same_on_every_page(self):
        for page in range(1, 3):
            body = self.books(q="garden", page=page, page_size=1)
            self.assertEqual((body["total"], body["summary"]), (2, MATCHING), page)

    def test_overdue_counts_every_page_not_the_one_on_screen(self):
        self.assertEqual(self.books(page_size=1)["summary"]["overdue"], 1)

    def test_response_shape_is_unchanged(self):
        body = self.books(genre="poetry", page_size=1)
        self.assertEqual(set(body), {"items", "page", "page_size", "total", "summary"})
        self.assertEqual(set(body["summary"]), {"titles", "copies", "available", "on_loan", "overdue"})


if __name__ == "__main__":
    unittest.main()
