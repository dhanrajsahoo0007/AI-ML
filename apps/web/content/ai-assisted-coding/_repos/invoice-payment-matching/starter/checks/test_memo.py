import unittest

from armatch.loader import load_invoices
from armatch.memo import find_invoice_ids
from checks.support import DATA

FORMS = ("INV-{n}", "inv {n}", "Inv#{n}", "INV{n}", "invoice: {n}", "Invoice #{n}", "paid inv-{n} thanks")


class TestMemo(unittest.TestCase):
    def test_five_digit_numbers_in_every_listed_form(self):
        for form in FORMS:
            memo = form.format(n="48213")
            self.assertEqual(find_invoice_ids(memo), ["INV-48213"], memo)

    def test_six_digit_numbers_in_every_listed_form(self):
        # Billing passed INV-99999 in October 2026.
        for form in FORMS:
            memo = form.format(n="100231")
            self.assertEqual(find_invoice_ids(memo), ["INV-100231"], memo)

    def test_several_ids_in_memo_order_each_once(self):
        self.assertEqual(find_invoice_ids("INV-100012, inv 99987 and INV-100012 again"),
                         ["INV-100012", "INV-99987"])
        self.assertEqual(find_invoice_ids("INV-48213/INV-48214"), ["INV-48213", "INV-48214"])

    def test_bare_numbers_and_payer_names_are_not_ids(self):
        for memo in ("", "MOSS AND FERN", "PO 55120", "48213", "order 100231"):
            self.assertEqual(find_invoice_ids(memo), [], memo)

    def test_every_invoice_id_in_the_sample_file_is_found(self):
        for invoice in load_invoices(DATA / "invoices.csv"):
            number = invoice.invoice_id[len("INV-"):]
            for memo in (invoice.invoice_id, f"inv {number} thanks"):
                self.assertEqual(find_invoice_ids(memo), [invoice.invoice_id], memo)


if __name__ == "__main__":
    unittest.main()
