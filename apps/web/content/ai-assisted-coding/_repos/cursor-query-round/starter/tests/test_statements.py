import unittest

from rowkit.query import Query
from rowkit.statements import statement_page
from tests.support import ids, sample_table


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
