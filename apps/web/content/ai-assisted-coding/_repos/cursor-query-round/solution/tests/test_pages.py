import base64
import json
import unittest
from decimal import Decimal

from rowkit.errors import InvalidTokenError, QueryError
from rowkit.pages import paginate
from rowkit.query import Query
from tests.support import ids, sample_table, small_table


def all_pages(query, page_size, token=None):
    seen = []
    while True:
        page = paginate(query, page_size, token)
        seen += ids(page.rows)
        token = page.next_token
        if token is None:
            return seen


def v1(offset):
    return base64.urlsafe_b64encode(json.dumps({"offset": offset, "v": 1}).encode()).rstrip(b"=").decode()


class TestPages(unittest.TestCase):
    def test_pages_cover_every_row_once(self):
        query = Query(sample_table()).where("account", "==", "acct-fernhill")
        self.assertEqual(all_pages(query, 7), ids(query.rows()))

    def test_page_size_must_be_positive(self):
        with self.assertRaises(QueryError):
            paginate(Query(sample_table()), 0)

    def test_unreadable_token(self):
        with self.assertRaises(InvalidTokenError):
            paginate(Query(sample_table()), 5, "not a token")


class TestOrderedPages(unittest.TestCase):
    """Part 2."""

    def test_pages_follow_order_by(self):
        query = Query(sample_table()).order_by("created_at", descending=True)
        self.assertEqual(all_pages(query, 10), ids(query.cursor().fetch_many(100)))

    def test_a_tie_across_a_page_boundary(self):
        table = small_table(9, amount=Decimal("12.30"), created_at=500)
        for field in ("amount", "created_at"):
            query = Query(table).order_by(field, descending=True)
            self.assertEqual(all_pages(query, 4), [f"tr-{i:03d}" for i in range(8, -1, -1)], field)

    def test_no_empty_last_page(self):
        self.assertIsNone(paginate(Query(small_table(8)), 4, paginate(Query(small_table(8)), 4).next_token).next_token)


class TestTokens(unittest.TestCase):
    def test_version_1_tokens_work_for_one_page(self):
        query = Query(small_table(10))
        page = paginate(query, 3, v1(4))
        self.assertEqual(ids(page.rows), ["tr-004", "tr-005", "tr-006"])
        self.assertEqual(all_pages(query, 3, page.next_token), ["tr-007", "tr-008", "tr-009"])

    def test_bad_tokens_fail_loudly(self):
        query = Query(small_table(10))
        for bad in (v1(-1), v1("2"), "x", paginate(query, 3).next_token[:-2]):
            with self.assertRaises(InvalidTokenError):
                paginate(query, 3, bad)

    def test_a_token_works_only_with_its_own_query(self):
        table = small_table(10)
        token = paginate(Query(table).order_by("amount"), 3).next_token
        with self.assertRaises(InvalidTokenError):
            paginate(Query(table).order_by("amount", descending=True), 3, token)

    def test_writes_before_the_last_row_shift_nothing(self):
        table = small_table(10)
        query = Query(table)
        first = paginate(query, 4)
        table.delete("tr-001")
        table.insert({**table.get("tr-000"), "id": "tr-000a"})
        self.assertEqual(all_pages(query, 4, first.next_token), [f"tr-{i:03d}" for i in range(4, 10)])
