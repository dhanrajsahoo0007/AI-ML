import unittest

from rowkit.errors import InvalidTokenError, QueryError
from rowkit.pages import paginate
from rowkit.query import Query
from tests.support import ids, sample_table


def all_pages(query, page_size):
    seen, token = [], None
    while True:
        page = paginate(query, page_size, token)
        seen += ids(page.rows)
        token = page.next_token
        if token is None:
            return seen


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
