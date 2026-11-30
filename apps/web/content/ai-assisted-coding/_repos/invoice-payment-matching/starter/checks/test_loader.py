import unittest
from datetime import date
from decimal import Decimal

from armatch.loader import DataError, load_invoices, load_payments, read_invoices, read_payments
from checks.support import DATA

LINE = '{"payment_id": "%s", "customer_id": "LANTERN", "received": "2026-11-23", "amount": %s, "memo": ""}'


class TestReadPayments(unittest.TestCase):
    def test_json_amounts_are_exact(self):
        # The bank writes amounts as JSON numbers. They must arrive as exact cents.
        for text in ("1347.60", "540.80", "0.10", "2043.30", "1234567.89"):
            [payment] = read_payments([LINE % ("BK-1", text)])
            self.assertEqual(payment.amount, Decimal(text), text)

    def test_sample_bank_file_amounts_are_whole_cents(self):
        for payment in load_payments(DATA / "payments.jsonl"):
            self.assertEqual(payment.amount, payment.amount.quantize(Decimal("0.01")), payment.payment_id)

    def test_quoted_amounts_still_work(self):
        [payment] = read_payments([LINE % ("BK-1", '"1347.60"')])
        self.assertEqual(payment.amount, Decimal("1347.60"))

    def test_sample_bank_file_in_file_order(self):
        payments = load_payments(DATA / "payments.jsonl")
        self.assertEqual(len(payments), 18)
        self.assertEqual(payments[0].payment_id, "BK-1123-01")
        self.assertEqual(payments[-1].payment_id, "BK-1127-05")
        self.assertEqual(payments[-1].received, date(2026, 11, 27))
        self.assertEqual(payments[-1].memo, "PO 55120")

    def test_a_repeated_payment_id_names_its_line(self):
        with self.assertRaises(DataError) as caught:
            read_payments([LINE % ("BK-1", "10.00"), "", LINE % ("BK-1", "20.00")])
        self.assertEqual(caught.exception.line, 3)


class TestReadInvoices(unittest.TestCase):
    def test_sample_invoice_file(self):
        invoices = load_invoices(DATA / "invoices.csv")
        self.assertEqual(len(invoices), 19)
        self.assertEqual([i.invoice_id for i in invoices[:3]], ["INV-99968", "INV-99973", "INV-99977"])
        first = invoices[0]
        self.assertEqual((first.customer_id, first.issued, first.due), ("LANTERN", date(2026, 9, 21), date(2026, 10, 21)))
        self.assertEqual((first.amount, first.balance), (Decimal("864.20"), Decimal("0.00")))

    def test_a_bad_amount_names_its_line(self):
        lines = [
            "invoice_id,customer_id,issued,due,amount,balance",
            "INV-50001,LANTERN,2026-10-01,2026-10-31,100.00,100.00",
            "INV-50002,LANTERN,2026-10-02,2026-11-01,1,250.00,1250.00",
        ]
        with self.assertRaises(DataError) as caught:
            read_invoices(lines)
        self.assertEqual(caught.exception.line, 3)


if __name__ == "__main__":
    unittest.main()
