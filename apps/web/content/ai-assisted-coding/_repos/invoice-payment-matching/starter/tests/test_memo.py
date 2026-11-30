import unittest

from armatch.loader import load_invoices
from armatch.memo import find_invoice_ids
from tests.support import DATA


class TestMemo(unittest.TestCase):
    def test_the_forms_customers_write(self):
        for memo in ("INV-48213", "inv 48213", "Inv#48213", "INV48213", "invoice: 48213", "paid inv-48213 thanks"):
            self.assertEqual(find_invoice_ids(memo), ["INV-48213"], memo)

    def test_several_ids_in_order_each_once(self):
        self.assertEqual(find_invoice_ids("INV-48213/INV-48214 and inv 48213"), ["INV-48213", "INV-48214"])

    def test_no_id(self):
        for memo in ("", "BRISK COFFEE BAR", "PO 55120", "48213"):
            self.assertEqual(find_invoice_ids(memo), [], memo)

    def test_every_invoice_id_in_the_sample_file_is_found(self):
        for invoice in load_invoices(DATA / "invoices.csv"):
            memo = f"payment for {invoice.invoice_id} thank you"
            self.assertEqual(find_invoice_ids(memo), [invoice.invoice_id], memo)


if __name__ == "__main__":
    unittest.main()
