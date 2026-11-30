import random
import unittest
from decimal import Decimal

from armatch.matcher import Matcher
from checks.support import applied, invoice, payment, random_books, run

M = Decimal


class TestTolerance(unittest.TestCase):
    def assert_no_match(self, result, payment_id):
        outcome = result.outcome(payment_id)
        self.assertEqual((list(outcome.allocations), outcome.reason), ([], "no_match"), payment_id)
        self.assertEqual(outcome.unapplied, outcome.payment.amount, payment_id)

    def test_short_payment_within_tolerance(self):
        result = run([invoice("INV-48213", "MOSSFERN", "1210.35", due="2026-11-08")],
                     [payment("BK-1", "MOSSFERN", "1206.85")], tolerance="5.00")
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "tolerance", M("1206.85"))])
        outcome = result.outcome("BK-1")
        self.assertEqual((outcome.unapplied, outcome.reason), (M("0.00"), None))
        self.assertEqual(result.balances["INV-48213"], M("3.50"))

    def test_over_payment_within_tolerance_keeps_the_extra_unapplied(self):
        result = run([invoice("INV-48213", "KILN", "610.00", due="2026-12-03")],
                     [payment("BK-1", "KILN", "612.50")], tolerance="5.00")
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "tolerance", M("610.00"))])
        outcome = result.outcome("BK-1")
        self.assertEqual((outcome.unapplied, outcome.reason), (M("2.50"), None))
        self.assertEqual(result.balances["INV-48213"], M("0.00"))

    def test_the_boundary_is_inclusive(self):
        books = [invoice("INV-48213", "KILN", "1000.00", due="2026-12-03")]
        for amount, matches in (("995.00", True), ("994.99", False), ("1005.00", True), ("1005.01", False)):
            result = run(books, [payment("BK-1", "KILN", amount)], tolerance="5.00")
            if matches:
                self.assertEqual([r for _, r, _ in applied(result, "BK-1")], ["tolerance"], amount)
            else:
                self.assert_no_match(result, "BK-1")

    def test_the_boundary_holds_for_amounts_floats_get_wrong(self):
        # Each pair differs by exactly the tolerance. In binary floating point
        # the difference comes out a hair above it.
        for owed, paid, tolerance in (("2048.30", "2043.30", "5.00"), ("1024.40", "1021.90", "2.50"),
                                      ("2050.30", "2045.30", "5.00")):
            result = run([invoice("INV-48213", "MOSSFERN", owed, due="2026-11-07")],
                         [payment("BK-1", "MOSSFERN", paid)], tolerance=tolerance)
            self.assertEqual(applied(result, "BK-1"), [("INV-48213", "tolerance", M(paid))], owed)

    def test_earliest_due_not_the_closest_amount(self):
        result = run([invoice("INV-48213", "MOSSFERN", "2400.00", due="2026-11-25"),
                      invoice("INV-48214", "MOSSFERN", "2403.50", due="2026-11-17")],
                     [payment("BK-1", "MOSSFERN", "2401.00")], tolerance="5.00")
        self.assertEqual(applied(result, "BK-1"), [("INV-48214", "tolerance", M("2401.00"))])

    def test_exact_wins_over_a_tolerance_match_due_sooner(self):
        result = run([invoice("INV-100001", "KILN", "612.40", due="2026-11-25"),
                      invoice("INV-100008", "KILN", "610.00", due="2026-12-03")],
                     [payment("BK-1", "KILN", "610.00")], tolerance="5.00")
        self.assertEqual(applied(result, "BK-1"), [("INV-100008", "exact", M("610.00"))])
        self.assertEqual(result.balances["INV-100001"], M("612.40"))

    def test_tolerance_never_takes_an_invoice_a_later_payment_matches_exactly(self):
        invoices = [invoice("INV-100002", "MOSSFERN", "2400.00", due="2026-11-10"),
                    invoice("INV-100006", "MOSSFERN", "2403.50", due="2026-12-02")]
        result = run(invoices, [payment("BK-1", "MOSSFERN", "2401.00", received="2026-11-24"),
                                payment("BK-2", "MOSSFERN", "2400.00", received="2026-11-25")], tolerance="5.00")
        self.assertEqual(applied(result, "BK-2"), [("INV-100002", "exact", M("2400.00"))])
        self.assertEqual(applied(result, "BK-1"), [("INV-100006", "tolerance", M("2401.00"))])
        self.assertEqual(result.balances["INV-100006"], M("2.50"))

    def test_tolerance_is_off_by_default(self):
        books = [invoice("INV-48213", "MOSSFERN", "1210.35", due="2026-11-08")]
        result = Matcher(books).match([payment("BK-1", "MOSSFERN", "1209.35")])
        self.assert_no_match(result, "BK-1")

    def test_payments_take_turns_in_bank_file_order(self):
        # Matching BK-1 to INV-48214 would let both payments match. The rule is
        # simpler: BK-1 goes first and takes the earliest due invoice in range.
        result = run([invoice("INV-48213", "KILN", "101.00", due="2026-11-01"),
                      invoice("INV-48214", "KILN", "98.00", due="2026-11-15")],
                     [payment("BK-1", "KILN", "100.00"), payment("BK-2", "KILN", "103.00")], tolerance="3.00")
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "tolerance", M("100.00"))])
        self.assert_no_match(result, "BK-2")

    def test_a_paid_invoice_is_never_a_tolerance_match(self):
        result = run([invoice("INV-48213", "KILN", "610.00", due="2026-12-03", balance="0.00"),
                      invoice("INV-48214", "KILN", "500.00", due="2026-12-04", balance="2.00")],
                     [payment("BK-1", "KILN", "1.50")], tolerance="5.00")
        self.assertEqual(applied(result, "BK-1"), [("INV-48214", "tolerance", M("1.50"))])


class TestStrongerRulesFirst(unittest.TestCase):
    def test_turning_the_tolerance_on_never_changes_a_memo_or_exact_match(self):
        rng = random.Random(20261130)
        for case in range(300):
            invoices, payments = random_books(rng)
            strong = {"memo", "exact"}
            without = run(invoices, payments, tolerance="0.00")
            with_tolerance = run(invoices, payments, tolerance="3.00")
            for before, after in zip(without.outcomes, with_tolerance.outcomes):
                kept = [(a.invoice_id, a.rule, a.amount) for a in before.allocations if a.rule in strong]
                now = [(a.invoice_id, a.rule, a.amount) for a in after.allocations if a.rule in strong]
                self.assertEqual(now, kept, f"case {case}, payment {before.payment.payment_id}")


if __name__ == "__main__":
    unittest.main()
