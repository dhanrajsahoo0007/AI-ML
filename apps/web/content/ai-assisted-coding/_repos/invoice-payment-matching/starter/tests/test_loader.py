import unittest
from datetime import date
from decimal import Decimal

from armatch.loader import DataError, load_invoices, load_payments, read_invoices
from tests.support import DATA


class TestLoader(unittest.TestCase):
    def test_reads_the_sample_invoice_file(self):
        invoices = load_invoices(DATA / "invoices.csv")
        self.assertEqual(len(invoices), 19)
        part_paid = next(i for i in invoices if i.invoice_id == "INV-99973")
        self.assertEqual(part_paid.customer_id, "QUAYSIDE")
        self.assertEqual(part_paid.due, date(2026, 10, 28))
        self.assertEqual(part_paid.amount, Decimal("1980.00"))
        self.assertEqual(part_paid.balance, Decimal("980.00"))

    def test_reads_the_sample_bank_file(self):
        payments = load_payments(DATA / "payments.jsonl")
        self.assertEqual(len(payments), 18)
        self.assertEqual(payments[0].payment_id, "BK-1123-01")
        mossfern = next(p for p in payments if p.payment_id == "BK-1125-03")
        self.assertEqual(mossfern.customer_id, "MOSSFERN")
        self.assertEqual(mossfern.received, date(2026, 11, 25))
        self.assertEqual(mossfern.amount, Decimal("2400.00"))
        self.assertEqual(mossfern.memo, "MOSS AND FERN")

    def test_a_bad_row_names_its_line(self):
        lines = [
            "invoice_id,customer_id,issued,due,amount,balance",
            "INV-50001,LANTERN,2026-10-01,2026-10-31,100.00,100.00",
            "INV-50002,LANTERN,2026-10-02,2026-10-32,100.00,100.00",
        ]
        with self.assertRaises(DataError) as caught:
            read_invoices(lines)
        self.assertEqual(caught.exception.line, 3)


if __name__ == "__main__":
    unittest.main()
