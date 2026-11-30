import io
import random
import tempfile
import unittest
from decimal import Decimal
from pathlib import Path

from armatch import cli
from armatch.report import write_matches, write_unmatched
from checks.support import DATA, REASONS, RULES, ZERO, applied, invoice, payment, random_books, run

M = Decimal


def books():
    return [
        invoice("INV-48230", "ORCHARD", "389.65", due="2026-11-29"),
        invoice("INV-48231", "ORCHARD", "512.40", due="2026-11-20"),
        invoice("INV-48232", "HARBOUR", "233.70", due="2026-12-09"),
        invoice("INV-48233", "ORCHARD", "120.00", due="2026-10-30", balance="0.00"),
    ]


class TestSeveralInvoices(unittest.TestCase):
    def test_pays_the_named_invoices_earliest_due_first(self):
        result = run(books(), [payment("BK-1", "ORCHARD", "902.05", memo="INV-48230 INV-48231 thanks")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48231", "memo", M("512.40")),
                                                    ("INV-48230", "memo", M("389.65"))])
        self.assertEqual(result.outcome("BK-1").unapplied, M("0.00"))

    def test_the_last_invoice_may_be_paid_in_part(self):
        result = run(books(), [payment("BK-1", "ORCHARD", "700.00", memo="INV-48230 INV-48231")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48231", "memo", M("512.40")),
                                                    ("INV-48230", "memo", M("187.60"))])
        self.assertEqual(result.balances["INV-48230"], M("202.05"))
        self.assertEqual(result.outcome("BK-1").unapplied, M("0.00"))

    def test_money_left_after_every_named_invoice_is_unapplied(self):
        result = run(books(), [payment("BK-1", "ORCHARD", "950.00", memo="INV-48230 INV-48231")])
        outcome = result.outcome("BK-1")
        self.assertEqual(len(outcome.allocations), 2)
        self.assertEqual((outcome.unapplied, outcome.reason), (M("47.95"), None))

    def test_an_invoice_the_money_does_not_reach_gets_nothing(self):
        result = run(books(), [payment("BK-1", "ORCHARD", "400.00", memo="INV-48230 INV-48231")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48231", "memo", M("400.00"))])
        self.assertEqual(result.balances["INV-48230"], M("389.65"))

    def test_one_bad_id_applies_nothing(self):
        cases = {
            "INV-48230 INV-48299": "unknown_invoice",
            "INV-48230 INV-48232": "customer_mismatch",
            "INV-48233 INV-48230": "already_paid",
            "INV-48299 INV-48232": "unknown_invoice",
            "INV-48232 INV-48299": "customer_mismatch",
        }
        for memo, reason in cases.items():
            result = run(books(), [payment("BK-1", "ORCHARD", "902.05", memo=memo)])
            outcome = result.outcome("BK-1")
            self.assertEqual((list(outcome.allocations), outcome.reason), ([], reason), memo)
            self.assertEqual(outcome.unapplied, M("902.05"), memo)
            for inv in books():
                self.assertEqual(result.balances[inv.invoice_id], inv.balance, memo)

    def test_the_same_id_twice_counts_once(self):
        result = run(books(), [payment("BK-1", "ORCHARD", "600.00", memo="INV-48231 and inv 48231")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48231", "memo", M("512.40"))])
        self.assertEqual(result.outcome("BK-1").unapplied, M("87.60"))


class TestReports(unittest.TestCase):
    def report_books(self):
        return [
            invoice("INV-99994", "ORCHARD", "726.90", due="2026-11-20"),
            invoice("INV-99995", "LANTERN", "300.00", due="2026-11-12"),
            invoice("INV-100003", "LANTERN", "905.10", due="2026-12-04"),
            invoice("INV-100010", "BRISK", "198.60", due="2026-11-20"),
            invoice("INV-100011", "BRISK", "50.00", due="2026-10-30", balance="0.00"),
        ]

    def report_payments(self):
        return [
            payment("BK-1", "LANTERN", "350.00", memo="INV-99995", received="2026-11-23"),
            payment("BK-2", "LANTERN", "500.00", memo="INV-100003 part payment", received="2026-11-24"),
            payment("BK-3", "HARBOUR", "726.90", memo="INV-99994", received="2026-11-25"),
            payment("BK-4", "BRISK", "99.30", received="2026-11-26"),
        ]

    def test_matches_report(self):
        result = run(self.report_books(), self.report_payments())
        out = io.StringIO()
        write_matches(result, out)
        self.assertEqual(out.getvalue().splitlines(), [
            "payment_id,invoice_id,rule,applied",
            "BK-1,INV-99995,memo,300.00",
            "BK-2,INV-100003,memo,500.00",
        ])

    def test_unmatched_report(self):
        result = run(self.report_books(), self.report_payments())
        out = io.StringIO()
        write_unmatched(result, out)
        self.assertEqual(out.getvalue().splitlines(), [
            "kind,id,customer_id,date,amount,reason",
            "payment,BK-1,LANTERN,2026-11-23,50.00,unapplied",
            "payment,BK-3,HARBOUR,2026-11-25,726.90,customer_mismatch",
            "payment,BK-4,BRISK,2026-11-26,99.30,no_match",
            "invoice,INV-99994,ORCHARD,2026-11-20,726.90,open",
            "invoice,INV-100010,BRISK,2026-11-20,198.60,open",
            "invoice,INV-100003,LANTERN,2026-12-04,405.10,part_paid",
        ])

    def test_command_line_on_the_sample_files(self):
        out, err = io.StringIO(), io.StringIO()
        code = cli.main([str(DATA / "invoices.csv"), str(DATA / "payments.jsonl"), "--tolerance", "5.00"],
                        out=out, err=err)
        self.assertEqual(code, 0, err.getvalue())
        self.assertEqual(out.getvalue().splitlines(), [
            "payment_id,invoice_id,rule,applied",
            "BK-1123-01,INV-99986,memo,1347.60",
            "BK-1123-02,INV-99990,exact,540.80",
            "BK-1123-03,INV-100011,memo,512.40",
            "BK-1123-03,INV-100005,memo,389.65",
            "BK-1124-02,INV-99973,exact,980.00",
            "BK-1124-03,INV-100006,tolerance,2401.00",
            "BK-1125-02,INV-99977,exact,540.80",
            "BK-1125-03,INV-100002,exact,2400.00",
            "BK-1125-04,INV-100008,exact,610.00",
            "BK-1126-01,INV-100004,memo,615.30",
            "BK-1126-02,INV-99981,tolerance,2043.30",
            "BK-1126-03,INV-99997,memo,458.15",
            "BK-1127-02,INV-100009,memo,500.00",
            "BK-1127-05,INV-100015,exact,742.25",
            "",
            "kind,id,customer_id,date,amount,reason",
            "payment,BK-1123-03,ORCHARD,2026-11-23,47.95,unapplied",
            "payment,BK-1124-01,HARBOUR,2026-11-24,726.90,customer_mismatch",
            "payment,BK-1125-01,LANTERN,2026-11-25,864.20,already_paid",
            "payment,BK-1126-01,QUAYSIDE,2026-11-26,84.70,unapplied",
            "payment,BK-1127-01,HARBOUR,2026-11-27,458.15,already_paid",
            "payment,BK-1127-03,ORCHARD,2026-11-27,210.00,unknown_invoice",
            "payment,BK-1127-04,BRISK,2026-11-27,99.30,no_match",
            "invoice,INV-99981,MOSSFERN,2026-11-07,5.00,part_paid",
            "invoice,INV-99994,ORCHARD,2026-11-20,726.90,open",
            "invoice,INV-100010,BRISK,2026-11-20,198.60,open",
            "invoice,INV-100001,KILN,2026-11-25,612.40,open",
            "invoice,INV-100006,MOSSFERN,2026-12-02,2.50,part_paid",
            "invoice,INV-100009,LANTERN,2026-12-04,405.10,part_paid",
            "invoice,INV-100012,HARBOUR,2026-12-09,233.70,open",
        ])

    def test_a_bad_bank_file_exits_2_with_its_line(self):
        with tempfile.TemporaryDirectory() as tmp:
            bank = Path(tmp) / "payments.jsonl"
            good = (DATA / "payments.jsonl").read_text(encoding="utf-8").splitlines()[0]
            bank.write_text(good + "\n" + '{"payment_id": "BK-2", "amount": 10.00,' + "\n", encoding="utf-8")
            out, err = io.StringIO(), io.StringIO()
            code = cli.main([str(DATA / "invoices.csv"), str(bank)], out=out, err=err)
        self.assertEqual(code, 2)
        self.assertIn("line 2", err.getvalue())
        self.assertNotIn("Traceback", err.getvalue())


class TestEveryCentAccountedFor(unittest.TestCase):
    def test_invariants_on_random_files(self):
        rng = random.Random(4521)
        for case in range(300):
            invoices, payments = random_books(rng)
            for tolerance in ("0.00", "3.00"):
                result = run(invoices, payments, tolerance=tolerance)
                label = f"case {case}, tolerance {tolerance}"
                self.assertEqual([o.payment.payment_id for o in result.outcomes],
                                 [p.payment_id for p in payments], label)
                owner = {inv.invoice_id: inv.customer_id for inv in invoices}
                paid_in = {inv.invoice_id: ZERO for inv in invoices}
                for outcome in result.outcomes:
                    pid = outcome.payment.payment_id
                    total = sum((a.amount for a in outcome.allocations), ZERO)
                    self.assertEqual(total + outcome.unapplied, outcome.payment.amount, f"{label}, {pid}")
                    self.assertGreaterEqual(outcome.unapplied, ZERO, f"{label}, {pid}")
                    if outcome.allocations:
                        self.assertIsNone(outcome.reason, f"{label}, {pid}")
                    else:
                        self.assertIn(outcome.reason, REASONS, f"{label}, {pid}")
                    for a in outcome.allocations:
                        self.assertGreater(a.amount, ZERO, f"{label}, {pid}")
                        self.assertIn(a.rule, RULES, f"{label}, {pid}")
                        self.assertEqual(owner[a.invoice_id], outcome.payment.customer_id, f"{label}, {pid}")
                        paid_in[a.invoice_id] += a.amount
                for inv in invoices:
                    left = result.balances[inv.invoice_id]
                    self.assertEqual(left, inv.balance - paid_in[inv.invoice_id], f"{label}, {inv.invoice_id}")
                    self.assertGreaterEqual(left, ZERO, f"{label}, {inv.invoice_id}")


if __name__ == "__main__":
    unittest.main()
