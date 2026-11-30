import unittest
from decimal import Decimal

from checks.support import applied, invoice, payment, run

M = Decimal


class TestExactAmount(unittest.TestCase):
    def assert_no_match(self, result, payment_id, amount):
        outcome = result.outcome(payment_id)
        self.assertEqual(list(outcome.allocations), [], payment_id)
        self.assertEqual(outcome.reason, "no_match", payment_id)
        self.assertEqual(outcome.unapplied, M(amount), payment_id)

    def test_pays_the_payers_invoice_of_that_amount(self):
        result = run([invoice("INV-48213", "LANTERN", "540.80", due="2026-11-01"),
                      invoice("INV-48214", "BRISK", "540.80", due="2026-11-04")],
                     [payment("BK-1", "BRISK", "540.80", memo="BRISK COFFEE BAR")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48214", "exact", M("540.80"))])
        self.assertEqual(result.outcome("BK-1").unapplied, M("0.00"))
        self.assertEqual(result.balances["INV-48214"], M("0.00"))
        self.assertEqual(result.balances["INV-48213"], M("540.80"))

    def test_earliest_due_wins_over_file_order(self):
        # Net-30 invoice issued first, net-14 invoice issued later but due sooner.
        result = run([invoice("INV-48213", "BRISK", "540.80", due="2026-11-04", issued="2026-10-05"),
                      invoice("INV-48219", "BRISK", "540.80", due="2026-11-02", issued="2026-10-19")],
                     [payment("BK-1", "BRISK", "540.80")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48219", "exact", M("540.80"))])

    def test_same_due_date_goes_to_the_first_in_the_invoice_file(self):
        # As text "INV-100010" sorts before "INV-99994"; the file has INV-99994 first.
        result = run([invoice("INV-99994", "BRISK", "198.60", due="2026-11-20"),
                      invoice("INV-100010", "BRISK", "198.60", due="2026-11-20")],
                     [payment("BK-1", "BRISK", "198.60")])
        self.assertEqual(applied(result, "BK-1"), [("INV-99994", "exact", M("198.60"))])

    def test_matches_what_is_still_owed_not_the_invoice_total(self):
        result = run([invoice("INV-48215", "QUAYSIDE", "1980.00", due="2026-10-28", balance="980.00")],
                     [payment("BK-1", "QUAYSIDE", "1980.00"), payment("BK-2", "QUAYSIDE", "980.00")])
        self.assert_no_match(result, "BK-1", "1980.00")
        self.assertEqual(applied(result, "BK-2"), [("INV-48215", "exact", M("980.00"))])

    def test_a_paid_invoice_is_never_matched(self):
        result = run([invoice("INV-48214", "LANTERN", "864.20", due="2026-10-21", balance="0.00")],
                     [payment("BK-1", "LANTERN", "864.20")])
        self.assert_no_match(result, "BK-1", "864.20")

    def test_never_another_customers_invoice(self):
        result = run([invoice("INV-48213", "BRISK", "540.80", due="2026-11-02")],
                     [payment("BK-1", "LANTERN", "540.80")])
        self.assert_no_match(result, "BK-1", "540.80")
        self.assertEqual(result.balances["INV-48213"], M("540.80"))

    def test_an_invoice_is_paid_once(self):
        result = run([invoice("INV-48213", "BRISK", "540.80", due="2026-11-02")],
                     [payment("BK-1", "BRISK", "540.80"), payment("BK-2", "BRISK", "540.80")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "exact", M("540.80"))])
        self.assert_no_match(result, "BK-2", "540.80")
        self.assertEqual(result.balances["INV-48213"], M("0.00"))

    def test_two_identical_payments_pay_two_invoices(self):
        result = run([invoice("INV-48213", "BRISK", "540.80", due="2026-11-16"),
                      invoice("INV-48219", "BRISK", "540.80", due="2026-11-02")],
                     [payment("BK-1", "BRISK", "540.80"), payment("BK-2", "BRISK", "540.80")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48219", "exact", M("540.80"))])
        self.assertEqual(applied(result, "BK-2"), [("INV-48213", "exact", M("540.80"))])

    def test_nothing_fits_is_no_match(self):
        result = run([invoice("INV-48213", "BRISK", "198.60", due="2026-11-20")],
                     [payment("BK-1", "BRISK", "99.30", memo="BRISK COFFEE BAR")])
        self.assert_no_match(result, "BK-1", "99.30")


class TestRulePriority(unittest.TestCase):
    def test_a_memo_later_in_the_file_keeps_its_invoice(self):
        invoices = [invoice("INV-48213", "LANTERN", "1347.60", due="2026-11-12"),
                    invoice("INV-48220", "LANTERN", "1347.60", due="2026-11-26")]
        result = run(invoices, [payment("BK-1", "LANTERN", "1347.60", received="2026-11-23"),
                                payment("BK-2", "LANTERN", "1347.60", memo="INV-48213", received="2026-11-24")])
        self.assertEqual(applied(result, "BK-2"), [("INV-48213", "memo", M("1347.60"))])
        self.assertEqual(applied(result, "BK-1"), [("INV-48220", "exact", M("1347.60"))])

    def test_exact_match_on_what_a_later_memo_payment_leaves_open(self):
        invoices = [invoice("INV-48213", "LANTERN", "1000.00", due="2026-11-12")]
        result = run(invoices, [payment("BK-1", "LANTERN", "400.00", received="2026-11-23"),
                                payment("BK-2", "LANTERN", "600.00", memo="INV-48213", received="2026-11-24")])
        self.assertEqual(applied(result, "BK-2"), [("INV-48213", "memo", M("600.00"))])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "exact", M("400.00"))])
        self.assertEqual(result.balances["INV-48213"], M("0.00"))


if __name__ == "__main__":
    unittest.main()
