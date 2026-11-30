import unittest
from decimal import Decimal

from rowkit.errors import QueryError
from rowkit.query import Query
from tests.support import ids, sample_table, small_table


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

    def test_ties_go_to_id_in_the_same_direction(self):
        table = small_table(6, amount=Decimal("5.00"))
        table.update("tr-002", amount=Decimal("9.00"))
        up = ids(Query(table).order_by("amount").cursor().fetch_many(10))
        down = ids(Query(table).order_by("amount", descending=True).cursor().fetch_many(10))
        self.assertEqual(up, ["tr-000", "tr-001", "tr-003", "tr-004", "tr-005", "tr-002"])
        self.assertEqual(down, list(reversed(up)))

    def test_limit_counts_every_read(self):
        cur = Query(small_table(5)).limit(2).cursor()
        cur.peek()
        self.assertEqual(len(list(cur)), 2)
        self.assertIsNone(cur.peek())

    def test_bad_order_and_limit(self):
        with self.assertRaises(QueryError):
            Query(small_table(1)).order_by("colour")
        for bad in (-1, 1.5, None):
            with self.assertRaises(QueryError):
                Query(small_table(1)).limit(bad)
