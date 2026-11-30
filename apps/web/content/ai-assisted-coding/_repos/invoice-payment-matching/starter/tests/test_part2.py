import unittest
from decimal import Decimal

from tests.support import applied, invoice, payment, run


class TestExactAmount(unittest.TestCase):
    def test_same_amount_same_customer(self):
        result = run([invoice("INV-48213", "BRISK", "540.80", due="2026-11-04"),
                      invoice("INV-48214", "LANTERN", "540.80", due="2026-11-01")],
                     [payment("BK-1", "BRISK", "540.80", memo="BRISK COFFEE BAR")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "exact", Decimal("540.80"))])

    def test_due_first_when_two_invoices_fit(self):
        result = run([invoice("INV-48213", "BRISK", "540.80", due="2026-11-02"),
                      invoice("INV-48214", "BRISK", "540.80", due="2026-11-16")],
                     [payment("BK-1", "BRISK", "540.80")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "exact", Decimal("540.80"))])

    def test_two_payments_of_the_same_amount_pay_two_invoices(self):
        result = run([invoice("INV-48213", "BRISK", "540.80", due="2026-11-02"),
                      invoice("INV-48214", "BRISK", "540.80", due="2026-11-16")],
                     [payment("BK-1", "BRISK", "540.80"), payment("BK-2", "BRISK", "540.80")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "exact", Decimal("540.80"))])
        self.assertEqual(applied(result, "BK-2"), [("INV-48214", "exact", Decimal("540.80"))])

    def test_nothing_fits(self):
        result = run([invoice("INV-48213", "BRISK", "540.80", due="2026-11-02")],
                     [payment("BK-1", "BRISK", "99.30")])
        outcome = result.outcome("BK-1")
        self.assertEqual(outcome.allocations, [])
        self.assertEqual(outcome.reason, "no_match")
        self.assertEqual(outcome.unapplied, Decimal("99.30"))


if __name__ == "__main__":
    unittest.main()
