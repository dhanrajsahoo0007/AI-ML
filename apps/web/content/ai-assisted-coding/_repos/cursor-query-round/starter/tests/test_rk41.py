"""RK-41, from reconciliation: a for loop over a cursor must see every transfer."""
import unittest

from rowkit.query import Query
from tests.support import ids, sample_table


class TestRk41(unittest.TestCase):
    def test_for_loop_sees_every_transfer(self):
        query = Query(sample_table()).where("account", "==", "acct-brindle")
        seen = [row["id"] for row in query.cursor()]
        self.assertEqual(seen, ids(query.rows()))

    def test_for_loop_totals_match_the_ledger(self):
        query = Query(sample_table()).where("account", "==", "acct-otterpop")
        total = sum(row["amount"] for row in query.cursor())
        self.assertEqual(total, sum(row["amount"] for row in query.rows()))
