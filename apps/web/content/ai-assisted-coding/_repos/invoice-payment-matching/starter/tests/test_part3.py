import unittest
from decimal import Decimal

from tests.support import applied, invoice, payment, run


class TestTolerance(unittest.TestCase):
    def test_short_by_a_bank_fee(self):
        result = run([invoice("INV-48213", "MOSSFERN", "1210.50", due="2026-11-08")],
                     [payment("BK-1", "MOSSFERN", "1206.00")], tolerance="5.00")
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "tolerance", Decimal("1206.00"))])
        self.assertEqual(result.balances["INV-48213"], Decimal("4.50"))

    def test_exact_beats_tolerance(self):
        result = run([invoice("INV-48213", "MOSSFERN", "2400.00", due="2026-11-10"),
                      invoice("INV-48214", "MOSSFERN", "2403.50", due="2026-12-02")],
                     [payment("BK-1", "MOSSFERN", "2400.00")], tolerance="5.00")
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "exact", Decimal("2400.00"))])

    def test_tolerance_is_off_by_default(self):
        result = run([invoice("INV-48213", "MOSSFERN", "1210.50", due="2026-11-08")],
                     [payment("BK-1", "MOSSFERN", "1206.00")])
        self.assertEqual(result.outcome("BK-1").reason, "no_match")


if __name__ == "__main__":
    unittest.main()
