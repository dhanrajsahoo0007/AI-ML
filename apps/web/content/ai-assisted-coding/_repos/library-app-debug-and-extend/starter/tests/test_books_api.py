"""The team's tests for the endpoints that are live today. They run against the sample in data/."""
import unittest
from datetime import date
from pathlib import Path

from wrenlib.app import create_app

DATA = Path(__file__).resolve().parent.parent / "data"
EXPORTED = date(2026, 3, 18)

FIRST_PAGE = [
    "WL-0039", "WL-0058", "WL-0040", "WL-0047", "WL-0020", "WL-0059", "WL-0056", "WL-0055", "WL-0005", "WL-0029",
    "WL-0003", "WL-0022", "WL-0032", "WL-0024", "WL-0016", "WL-0038", "WL-0023", "WL-0008", "WL-0012", "WL-0041",
]


def get(app, path, **query):
    return app.handle({"method": "GET", "path": path, "query": {k: str(v) for k, v in query.items()}})


class TestListBooks(unittest.TestCase):
    def setUp(self):
        self.app = create_app(DATA, EXPORTED)

    def test_first_page_uses_the_default_page_size(self):
        body = get(self.app, "/books")["body"]
        self.assertEqual([item["id"] for item in body["items"]], FIRST_PAGE)
        self.assertEqual((body["page"], body["page_size"], body["total"]), (1, 20, 57))

    def test_last_page_is_partial_and_the_next_one_is_empty(self):
        self.assertEqual(len(get(self.app, "/books", page=3)["body"]["items"]), 17)
        body = get(self.app, "/books", page=4)["body"]
        self.assertEqual((body["items"], body["total"]), ([], 57))

    def test_titles_held_only_in_the_vault_are_hidden(self):
        everything = get(self.app, "/books", page_size=100)["body"]["items"]
        self.assertNotIn("WL-0017", [item["id"] for item in everything])

    def test_item_fields(self):
        item = get(self.app, "/books", page=2)["body"]["items"][0]
        self.assertEqual(item, {"id": "WL-0034", "title": "Pip and the Puddle Monster", "author": "Tilly Barnes",
                                "genre": "children", "format": "book", "year": 2020, "copies": 2, "available": 1})

    def test_branch_picker_narrows_the_rows(self):
        body = get(self.app, "/books", branch="elm", page_size=100)["body"]
        self.assertEqual(body["total"], 23)
        orchard = [item for item in body["items"] if item["id"] == "WL-0030"]
        self.assertEqual([(i["copies"], i["available"]) for i in orchard], [(1, 1)])

    def test_summary_for_the_whole_catalogue(self):
        summary = get(self.app, "/books", page_size=100)["body"]["summary"]
        self.assertEqual(summary, {"titles": 57, "copies": 116, "available": 74, "on_loan": 42, "overdue": 15})

    def test_bad_paging_is_rejected(self):
        for query, param in (({"page": 0}, "page"), ({"page": "two"}, "page"), ({"page_size": 101}, "page_size")):
            response = get(self.app, "/books", **query)
            self.assertEqual(response["status"], 400, query)
            self.assertEqual(response["body"]["error"]["code"], "invalid_param")
            self.assertEqual(response["body"]["error"]["param"], param)

    def test_unknown_and_staff_only_branches_are_rejected(self):
        for branch in ("nowhere", "vault"):
            response = get(self.app, "/books", branch=branch)
            self.assertEqual((response["status"], response["body"]["error"]["param"]), (400, "branch"))


class TestOtherEndpoints(unittest.TestCase):
    def setUp(self):
        self.app = create_app(DATA, EXPORTED)

    def test_book_detail(self):
        body = get(self.app, "/books/WL-0030")["body"]
        self.assertEqual(body["title"], "The Salt Orchard")
        self.assertEqual([(c["id"], c["branch"], c["status"]) for c in body["copies"]],
                         [("C-00011", "cen", "available"), ("C-00013", "cen", "available"),
                          ("C-00037", "elm", "available")])

    def test_vault_only_book_is_not_found(self):
        response = get(self.app, "/books/WL-0017")
        self.assertEqual((response["status"], response["body"]["error"]["code"]), (404, "not_found"))

    def test_branch_picker_options(self):
        items = get(self.app, "/branches")["body"]["items"]
        self.assertEqual([b["id"] for b in items], ["cen", "elm", "har", "oak"])

    def test_branch_report_network_totals(self):
        network = get(self.app, "/reports/branches")["body"]["network"]
        self.assertEqual(network, {"copies": 116, "available": 74, "on_loan": 42, "overdue": 15})


if __name__ == "__main__":
    unittest.main()
