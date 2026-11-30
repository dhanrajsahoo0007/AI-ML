"""What already worked must keep working: paging, order, the branch picker, errors and the other routes."""
import unittest

from checks.support import TABLE_ORDER, assert_bad_param, books, get, ids, sample_app, tiny_app

SAMPLE_FIRST_PAGE = [
    "WL-0039", "WL-0058", "WL-0040", "WL-0047", "WL-0020", "WL-0059", "WL-0056", "WL-0055", "WL-0005", "WL-0029",
    "WL-0003", "WL-0022", "WL-0032", "WL-0024", "WL-0016", "WL-0038", "WL-0023", "WL-0008", "WL-0012", "WL-0041",
]


class TestListUnchanged(unittest.TestCase):
    def setUp(self):
        self.app = tiny_app()

    def test_table_order_is_title_ignoring_case_and_accents_then_id(self):
        self.assertEqual(ids(books(self.app)), TABLE_ORDER)

    def test_paging(self):
        body = books(self.app, page=2, page_size=4)
        self.assertEqual((ids(body), body["page"], body["page_size"], body["total"]),
                         (["T05", "T02", "T04", "T08"], 2, 4, 9))
        self.assertEqual(books(self.app, page=9, page_size=4)["items"], [])

    def test_sample_catalogue_first_page(self):
        body = books(sample_app())
        self.assertEqual((ids(body), body["total"]), (SAMPLE_FIRST_PAGE, 57))

    def test_branch_picker_rows(self):
        body = books(self.app, branch="mill")
        rows = {item["id"]: (item["copies"], item["available"]) for item in body["items"]}
        self.assertEqual(rows, {"T03": (1, 0), "T09": (1, 1), "T01": (2, 0), "T02": (1, 1), "T04": (1, 0)})
        self.assertEqual(ids(books(self.app, branch="")), TABLE_ORDER)

    def test_existing_param_errors(self):
        for query, param in (({"page": 0}, "page"), ({"page": "two"}, "page"), ({"page_size": 0}, "page_size"),
                             ({"page_size": 101}, "page_size"), ({"branch": "vault"}, "branch"),
                             ({"branch": "nowhere"}, "branch")):
            assert_bad_param(self, get(self.app, "/books", **query), param)


class TestOtherRoutesUnchanged(unittest.TestCase):
    def setUp(self):
        self.app = tiny_app()

    def test_book_detail(self):
        body = get(self.app, "/books/T07")["body"]
        self.assertEqual(body["copies"], [{"id": "C01", "branch": "quay", "status": "overdue", "due": "2026-06-01"},
                                          {"id": "C02", "branch": "quay", "status": "available", "due": None}])

    def test_a_copy_due_today_is_on_loan_not_overdue(self):
        body = get(self.app, "/books/T03")["body"]
        self.assertEqual(body["copies"], [{"id": "C03", "branch": "mill", "status": "on_loan", "due": "2026-06-10"}])

    def test_vault_only_and_unknown_books_are_not_found(self):
        for book_id in ("T06", "NOPE"):
            response = get(self.app, f"/books/{book_id}")
            self.assertEqual((response["status"], response["body"]["error"]["code"]), (404, "not_found"))

    def test_branch_picker_options(self):
        self.assertEqual(get(self.app, "/branches")["body"],
                         {"items": [{"id": "quay", "name": "Quay Street"}, {"id": "mill", "name": "Mill Lane"}]})

    def test_branch_report_stays_network_wide(self):
        body = get(self.app, "/reports/branches", q="harb", branch="mill")["body"]
        self.assertEqual([(i["branch"], i["copies"], i["available"], i["on_loan"], i["overdue"]) for i in body["items"]],
                         [("mill", 6, 2, 4, 1), ("quay", 8, 5, 3, 2)])
        self.assertEqual(body["network"], {"copies": 14, "available": 7, "on_loan": 7, "overdue": 3})

    def test_sample_branch_report(self):
        network = get(sample_app(), "/reports/branches")["body"]["network"]
        self.assertEqual(network, {"copies": 116, "available": 74, "on_loan": 42, "overdue": 15})


if __name__ == "__main__":
    unittest.main()
