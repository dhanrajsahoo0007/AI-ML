"""Tests the team wrote for LIB-204 before anyone built it. They fail until the search exists."""
import unittest
from datetime import date
from pathlib import Path

from wrenlib.app import create_app

DATA = Path(__file__).resolve().parent.parent / "data"
EXPORTED = date(2026, 3, 18)


def get(app, path, **query):
    return app.handle({"method": "GET", "path": path, "query": {k: str(v) for k, v in query.items()}})


class TestSearch(unittest.TestCase):
    def setUp(self):
        self.app = create_app(DATA, EXPORTED)

    def test_search_finds_a_title(self):
        body = get(self.app, "/books", q="Orchard")["body"]
        self.assertEqual([item["id"] for item in body["items"]], ["WL-0030", "WL-0036"])
        self.assertEqual(body["total"], 2)

    def test_search_works_with_the_branch_picker(self):
        body = get(self.app, "/books", q="Orchard", branch="elm")["body"]
        self.assertEqual([item["id"] for item in body["items"]], ["WL-0030"])

    def test_genre_dropdown(self):
        body = get(self.app, "/books", genre="poetry")["body"]
        self.assertEqual(body["total"], 4)
        self.assertEqual({item["genre"] for item in body["items"]}, {"poetry"})

    def test_format_dropdown(self):
        body = get(self.app, "/books", format="audiobook")["body"]
        self.assertEqual(body["total"], 8)
        self.assertEqual({item["format"] for item in body["items"]}, {"audiobook"})

    def test_unknown_genre_is_rejected(self):
        response = get(self.app, "/books", genre="romance")
        self.assertEqual(response["status"], 400)
        self.assertEqual(response["body"]["error"]["code"], "invalid_param")
        self.assertEqual(response["body"]["error"]["param"], "genre")


if __name__ == "__main__":
    unittest.main()
