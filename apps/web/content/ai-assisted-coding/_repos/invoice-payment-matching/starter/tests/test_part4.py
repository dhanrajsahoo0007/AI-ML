import io
import unittest
from decimal import Decimal

from armatch.cli import main
from tests.support import DATA, applied, invoice, payment, run


class TestSeveralInvoices(unittest.TestCase):
    def test_one_payment_for_two_invoices(self):
        result = run([invoice("INV-48213", "ORCHARD", "389.65", due="2026-11-20"),
                      invoice("INV-48214", "ORCHARD", "512.40", due="2026-11-29")],
                     [payment("BK-1", "ORCHARD", "902.05", memo="INV-48213 INV-48214")])
        self.assertEqual(applied(result, "BK-1"), [("INV-48213", "memo", Decimal("389.65")),
                                                    ("INV-48214", "memo", Decimal("512.40"))])
        self.assertEqual(result.outcome("BK-1").unapplied, Decimal("0.00"))


class TestCommandLine(unittest.TestCase):
    def test_runs_on_the_sample_files(self):
        out, err = io.StringIO(), io.StringIO()
        code = main([str(DATA / "invoices.csv"), str(DATA / "payments.jsonl"), "--tolerance", "5.00"],
                    out=out, err=err)
        self.assertEqual(code, 0, err.getvalue())
        lines = out.getvalue().splitlines()
        self.assertEqual(lines[0], "payment_id,invoice_id,rule,applied")
        self.assertIn("kind,id,customer_id,date,amount,reason", lines)


if __name__ == "__main__":
    unittest.main()
