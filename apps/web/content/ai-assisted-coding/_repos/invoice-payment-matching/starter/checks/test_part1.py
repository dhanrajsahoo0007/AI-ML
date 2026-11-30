import unittest
from decimal import Decimal

from checks.support import applied, invoice, payment, run

M = Decimal


def books():
    return [
        invoice("INV-48213", "LANTERN", "1347.60", due="2026-11-12"),
        invoice("INV-48214", "LANTERN", "864.20", due="2026-10-21", balance="0.00"),
        invoice("INV-48215", "QUAYSIDE", "1980.00", due="2026-10-28", balance="980.00"),
        invoice("INV-100002", "ORCHARD", "726.90", due="2026-11-20"),
    ]


class TestMemoRule(unittest.TestCase):
    def assert_nothing_applied(self, result, payment_id, reason, amount):
        outcome = result.outcome(payment_id)
        self.assertEqual(list(outcome.allocations), [], payment_id)
        self.assertEqual(outcome.reason, reason, payment_id)
        self.assertEqual(outcome.unapplied, M(amount), payment_id)

    def assert_balances_untouched(self, result):
        for inv in books():
            self.assertEqual(result.balances[inv.invoice_id], inv.balance, inv.invoice_id)

    def test_pays_the_invoice_it_names(self):
        result = run(books(), [payment("BK-1", "LANTERN", "1347.60", memo="INV-48213")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "memo", M("1347.60"))])
        outcome = result.outcome("BK-1")
        self.assertEqual((outcome.unapplied, outcome.reason), (M("0.00"), None))
        self.assertEqual(result.balances["INV-48213"], M("0.00"))

    def test_six_digit_invoice_number_in_the_memo(self):
        result = run(books(), [payment("BK-1", "ORCHARD", "726.90", memo="inv 100002")])
        self.assertEqual(applied(result, "BK-1"), [("INV-100002", "memo", M("726.90"))])

    def test_unknown_invoice_applies_nothing(self):
        result = run(books(), [payment("BK-1", "LANTERN", "864.20", memo="INV-48299")])
        self.assert_nothing_applied(result, "BK-1", "unknown_invoice", "864.20")
        self.assert_balances_untouched(result)

    def test_memo_never_falls_back_to_amount_matching(self):
        # INV-48213 owes exactly 1347.60, but the memo names another invoice.
        result = run(books(), [payment("BK-1", "LANTERN", "1347.60", memo="INV-48299")], tolerance="5.00")
        self.assert_nothing_applied(result, "BK-1", "unknown_invoice", "1347.60")
        self.assert_balances_untouched(result)

    def test_another_customers_invoice_applies_nothing(self):
        # Right id, right amount, wrong payer.
        result = run(books(), [payment("BK-1", "HARBOUR", "1347.60", memo="INV-48213")])
        self.assert_nothing_applied(result, "BK-1", "customer_mismatch", "1347.60")
        self.assert_balances_untouched(result)

    def test_invoice_paid_before_the_run(self):
        result = run(books(), [payment("BK-1", "LANTERN", "864.20", memo="INV-48214")])
        self.assert_nothing_applied(result, "BK-1", "already_paid", "864.20")

    def test_customer_who_pays_the_same_invoice_twice(self):
        result = run(books(), [payment("BK-1", "LANTERN", "1347.60", memo="INV-48213"),
                               payment("BK-2", "LANTERN", "1347.60", memo="INV-48213")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "memo", M("1347.60"))])
        self.assert_nothing_applied(result, "BK-2", "already_paid", "1347.60")

    def test_short_payment_is_applied_and_the_rest_stays_open(self):
        result = run(books(), [payment("BK-1", "LANTERN", "1000.00", memo="INV-48213")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "memo", M("1000.00"))])
        outcome = result.outcome("BK-1")
        self.assertEqual((outcome.unapplied, outcome.reason), (M("0.00"), None))
        self.assertEqual(result.balances["INV-48213"], M("347.60"))

    def test_over_payment_pays_the_invoice_and_keeps_the_rest(self):
        result = run(books(), [payment("BK-1", "LANTERN", "1500.00", memo="INV-48213")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "memo", M("1347.60"))])
        outcome = result.outcome("BK-1")
        self.assertEqual((outcome.unapplied, outcome.reason), (M("152.40"), None))
        self.assertEqual(result.balances["INV-48213"], M("0.00"))

    def test_part_paid_invoice_is_paid_by_what_it_still_owes(self):
        result = run(books(), [payment("BK-1", "QUAYSIDE", "980.00", memo="INV-48215")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48215", "memo", M("980.00"))])
        self.assertEqual(result.outcome("BK-1").unapplied, M("0.00"))
        self.assertEqual(result.balances["INV-48215"], M("0.00"))

    def test_two_short_payments_add_up(self):
        result = run(books(), [payment("BK-1", "LANTERN", "1000.00", memo="INV-48213"),
                               payment("BK-2", "LANTERN", "347.60", memo="inv 48213")])
        self.assertEqual(applied(result, "BK-2"), [("INV-48213", "memo", M("347.60"))])
        self.assertEqual(result.balances["INV-48213"], M("0.00"))

    def test_tolerance_does_not_change_a_memo_payment(self):
        result = run(books(), [payment("BK-1", "LANTERN", "1346.60", memo="INV-48213")], tolerance="5.00")
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "memo", M("1346.60"))])
        self.assertEqual(result.balances["INV-48213"], M("1.00"))

    def test_one_outcome_per_payment_in_bank_file_order(self):
        payments = [payment("BK-3", "LANTERN", "864.20", memo="INV-48214"),
                    payment("BK-1", "LANTERN", "1347.60", memo="INV-48213"),
                    payment("BK-2", "ORCHARD", "10.00", memo="INV-48299")]
        result = run(books(), payments)
        self.assertEqual([o.payment.payment_id for o in result.outcomes], ["BK-3", "BK-1", "BK-2"])
        self.assertEqual(sorted(result.balances), sorted(i.invoice_id for i in books()))


if __name__ == "__main__":
    unittest.main()
