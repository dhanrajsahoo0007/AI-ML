"""Part 3 (LIB-212): the summary above the table covers exactly the matching titles, on every page,
and the response keeps its shape."""
import unittest

from checks.support import EVERYTHING, assert_bad_param, books, case, every_page, get, tiny_app

BODY_KEYS = {"items", "page", "page_size", "total", "summary"}
SUMMARY_KEYS = {"titles", "copies", "available", "on_loan", "overdue"}
ITEM_KEYS = {"id", "title", "author", "genre", "format", "year", "copies", "available"}


def numbers(titles, copies, available, on_loan, overdue):
    return {"titles": titles, "copies": copies, "available": available, "on_loan": on_loan, "overdue": overdue}


class TestSummaryFollowsFilters(unittest.TestCase):
    def setUp(self):
        self.app = tiny_app()

    def test_branch_picker_narrows_the_summary(self):
        self.assertEqual(books(self.app, branch="quay")["summary"], numbers(6, 8, 5, 3, 2))
        self.assertEqual(books(self.app, branch="mill")["summary"], numbers(5, 6, 2, 4, 1))

    def test_search_narrows_the_summary(self):
        self.assertEqual(books(self.app, q="calderon")["summary"], numbers(2, 3, 1, 2, 0))
        self.assertEqual(books(self.app, q="harb")["summary"], numbers(5, 7, 3, 4, 2))
        self.assertEqual(books(self.app, q="zoe")["summary"], numbers(2, 3, 3, 0, 0))

    def test_dropdowns_narrow_the_summary(self):
        self.assertEqual(books(self.app, genre="mystery")["summary"], numbers(4, 6, 2, 4, 2))
        self.assertEqual(books(self.app, format="audiobook")["summary"], numbers(2, 3, 0, 3, 1))
        self.assertEqual(books(self.app, genre="mystery", format="audiobook")["summary"], numbers(1, 1, 0, 1, 0))

    def test_every_filter_at_once(self):
        self.assertEqual(books(self.app, genre="mystery", q="glass", branch="quay")["summary"],
                         numbers(1, 2, 1, 1, 1))
        self.assertEqual(books(self.app, q="harb", branch="mill")["summary"], numbers(2, 2, 0, 2, 0))

    def test_summary_agrees_with_the_rows_for_every_filter(self):
        queries = [{"branch": "quay"}, {"q": "harb"}, {"q": "etude"}, {"genre": "mystery"},
                   {"format": "book", "branch": "mill"}, {"q": "glass", "genre": "mystery"}, {"q": "nothing"}]
        for query in queries:
            with case(**query):
                body = books(self.app, page_size=2, **query)
                items = every_page(self.app, page_size=2, **query)
                summary = body["summary"]
                self.assertEqual(summary["titles"], body["total"])
                self.assertEqual(summary["titles"], len(items))
                self.assertEqual(summary["copies"], sum(item["copies"] for item in items))
                self.assertEqual(summary["available"], sum(item["available"] for item in items))
                self.assertEqual(summary["on_loan"], summary["copies"] - summary["available"])

    def test_summary_is_the_same_on_every_page(self):
        for page in range(1, 6):
            with case(page=page):
                self.assertEqual(books(self.app, page=page, page_size=2)["summary"], EVERYTHING)

    def test_overdue_counts_every_matching_title_not_one_page(self):
        self.assertEqual(books(self.app, page_size=2)["summary"]["overdue"], 3)
        self.assertEqual(books(self.app, page_size=1, branch="quay")["summary"]["overdue"], 2)

    def test_a_page_past_the_end_keeps_the_summary(self):
        body = books(self.app, page=50, page_size=2)
        self.assertEqual((body["items"], body["summary"]), ([], EVERYTHING))

    def test_with_no_filter_the_summary_still_covers_every_public_branch(self):
        self.assertEqual(books(self.app)["summary"], EVERYTHING)
        self.assertEqual(books(self.app, branch="", page_size=100)["summary"], EVERYTHING)


class TestResponseShape(unittest.TestCase):
    QUERIES = [{}, {"branch": "mill"}, {"q": "harb"}, {"genre": "mystery", "format": "book"}, {"q": "nothing"}]

    def setUp(self):
        self.app = tiny_app()

    def test_list_body_keys_are_unchanged(self):
        for query in self.QUERIES:
            with case(**query):
                body = books(self.app, **query)
                self.assertEqual(set(body), BODY_KEYS)
                self.assertIsInstance(body["items"], list)
                for key in ("page", "page_size", "total"):
                    self.assertIs(type(body[key]), int, key)

    def test_summary_keys_and_types_are_unchanged(self):
        for query in self.QUERIES:
            with case(**query):
                summary = books(self.app, **query)["summary"]
                self.assertEqual(set(summary), SUMMARY_KEYS)
                for key, value in summary.items():
                    self.assertIs(type(value), int, f"summary[{key!r}] = {value!r}")

    def test_item_keys_and_types_are_unchanged(self):
        for query in self.QUERIES[:4]:
            with case(**query):
                for item in books(self.app, **query)["items"]:
                    self.assertEqual(set(item), ITEM_KEYS)
                    for key in ("year", "copies", "available"):
                        self.assertIs(type(item[key]), int, key)

    def test_errors_for_the_new_params_use_the_existing_error_body(self):
        assert_bad_param(self, get(self.app, "/books", page=0), "page")
        for query, param in (({"genre": "romance"}, "genre"), ({"format": "vinyl"}, "format"),
                             ({"q": "y" * 150}, "q")):
            with case(**query):
                assert_bad_param(self, get(self.app, "/books", **query), param)


if __name__ == "__main__":
    unittest.main()
