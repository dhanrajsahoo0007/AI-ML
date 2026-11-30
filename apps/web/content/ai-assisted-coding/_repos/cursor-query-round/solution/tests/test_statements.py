import unittest

from rowkit.query import Query
from rowkit.statements import statement_page
from tests.support import ids, sample_table, small_table


class TestStatements(unittest.TestCase):
    def setUp(self):
        self.table = sample_table()

    def read_all(self, account, page_size):
        seen, token = [], None
        while True:
            page = statement_page(self.table, account, token, page_size=page_size)
            seen += page.rows
            token = page.next_token
            if token is None:
                return seen

    def test_newest_first_every_row_once(self):
        rows = Query(self.table).where("account", "==", "acct-otterpop").rows()
        expected = sorted(rows, key=lambda r: (r["created_at"], r["id"]), reverse=True)
        self.assertEqual(ids(self.read_all("acct-otterpop", 5)), ids(expected))

    def test_only_the_account_asked_for(self):
        self.assertEqual({r["account"] for r in self.read_all("acct-brindle", 50)}, {"acct-brindle"})


class TestInc2291(unittest.TestCase):
    """Exports while payouts insert new transfers and expire-holds deletes old ones."""

    def setUp(self):
        self.table = small_table(12)   # tr-000 .. tr-011, one second apart: newest is tr-011
        self.newest_first = [f"tr-{i:03d}" for i in range(11, -1, -1)]

    def export(self, after_first_page):
        page = statement_page(self.table, "acct-test", page_size=4)
        seen = ids(page.rows)
        after_first_page(page)
        token = page.next_token
        while token is not None:
            page = statement_page(self.table, "acct-test", token, page_size=4)
            seen += ids(page.rows)
            token = page.next_token
        return seen

    def test_a_new_transfer_at_the_top_is_not_a_duplicate(self):
        def payout(page):
            self.table.insert({**self.table.get("tr-000"), "id": "tr-new", "created_at": 9_999})
        self.assertEqual(self.export(payout), self.newest_first)

    def test_an_expired_hold_is_not_a_miss(self):
        def expire(page):
            self.table.delete("tr-010")   # listed on page 1
        self.assertEqual(self.export(expire), self.newest_first)

    def test_the_last_listed_row_deleted(self):
        def expire(page):
            self.table.delete(page.rows[-1]["id"])
        self.assertEqual(self.export(expire), self.newest_first)
