import unittest
from decimal import Decimal

from rowkit.errors import QueryError
from rowkit.query import Query
from tests.support import sample_table


class TestWhere(unittest.TestCase):
    def setUp(self):
        self.table = sample_table()

    def test_conditions_combine_with_and(self):
        rows = Query(self.table).where("account", "==", "acct-brindle").where("status", "==", "settled").rows()
        self.assertTrue(rows)
        self.assertTrue(all(r["account"] == "acct-brindle" and r["status"] == "settled" for r in rows))

    def test_amounts_compare_as_decimals(self):
        rows = Query(self.table).where("amount", ">=", Decimal("100")).rows()
        self.assertTrue(rows)
        self.assertTrue(all(r["amount"] >= Decimal("100") for r in rows))

    def test_in_operator(self):
        rows = Query(self.table).where("status", "in", ["pending", "returned"]).rows()
        self.assertEqual({r["status"] for r in rows}, {"pending", "returned"})

    def test_bad_conditions_are_refused(self):
        with self.assertRaises(QueryError):
            Query(self.table).where("colour", "==", "red")
        with self.assertRaises(QueryError):
            Query(self.table).where("amount", "~", Decimal("1"))
        with self.assertRaises(QueryError):
            Query(self.table).where("amount", ">", 99.5)

    def test_where_returns_a_new_query(self):
        everything = Query(self.table)
        everything.where("account", "==", "acct-brindle")
        self.assertEqual(everything.count(), 72)


class TestOrderAndLimit(unittest.TestCase):
    """Part 2."""

    def test_order_by_amount(self):
        rows = Query(sample_table()).order_by("amount").cursor().fetch_many(100)
        amounts = [r["amount"] for r in rows]
        self.assertEqual(amounts, sorted(amounts))
        self.assertEqual(len(rows), 72)

    def test_limit(self):
        self.assertEqual(len(Query(sample_table()).limit(5).cursor().fetch_many(100)), 5)
