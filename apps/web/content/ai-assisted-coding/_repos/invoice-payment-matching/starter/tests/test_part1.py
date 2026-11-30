import unittest
from decimal import Decimal

from tests.support import applied, invoice, payment, run


class TestMemoRule(unittest.TestCase):
    def test_memo_pays_the_invoice_it_names(self):
        result = run([invoice("INV-48213", "LANTERN", "1347.60", due="2026-11-12")],
                     [payment("BK-1", "LANTERN", "1347.60", memo="INV-48213")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "memo", Decimal("1347.60"))])
        self.assertEqual(result.balances["INV-48213"], Decimal("0.00"))

    def test_unknown_invoice(self):
        result = run([invoice("INV-48213", "LANTERN", "1347.60", due="2026-11-12")],
                     [payment("BK-1", "LANTERN", "1347.60", memo="INV-48299")])
        outcome = result.outcome("BK-1")
        self.assertEqual(outcome.allocations, [])
        self.assertEqual(outcome.reason, "unknown_invoice")
        self.assertEqual(outcome.unapplied, Decimal("1347.60"))

    def test_invoice_already_paid(self):
        result = run([invoice("INV-48213", "LANTERN", "1347.60", due="2026-11-12", balance="0.00")],
                     [payment("BK-1", "LANTERN", "1347.60", memo="INV-48213")])
        self.assertEqual(result.outcome("BK-1").reason, "already_paid")

    def test_short_payment_leaves_the_rest_open(self):
        result = run([invoice("INV-48213", "LANTERN", "1000.00", due="2026-11-12")],
                     [payment("BK-1", "LANTERN", "600.00", memo="INV-48213")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "memo", Decimal("600.00"))])
        self.assertEqual(result.balances["INV-48213"], Decimal("400.00"))


if __name__ == "__main__":
    unittest.main()
