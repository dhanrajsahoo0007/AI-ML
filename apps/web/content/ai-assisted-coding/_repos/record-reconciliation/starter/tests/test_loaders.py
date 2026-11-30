import re
import unittest
from datetime import date

from recon.loaders import load_sources, load_truth
from tests.support import DATA


class TestLoaders(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.records = load_sources(DATA / "sample")

    def test_all_three_sources_load(self):
        sources = {r.source for r in self.records}
        self.assertEqual(sources, {"crm", "billing", "support"})
        for r in self.records:
            self.assertTrue(r.record_id.startswith(r.source + ":"), r.record_id)

    def test_record_ids_are_unique(self):
        ids = [r.record_id for r in self.records]
        self.assertEqual(len(ids), len(set(ids)))

    def test_billing_dates_are_day_first(self):
        # billing.csv writes 31/01/2025; a month-first reading would fail or swap day and month.
        for r in self.records:
            if r.source == "billing":
                self.assertTrue(date(2025, 1, 1) <= r.updated <= date(2026, 11, 30), r)

    def test_support_values_are_kept_as_written(self):
        # Loaders do not clean: the support export has emails with spaces around them.
        self.assertTrue(any(r.email != r.email.strip() for r in self.records if r.source == "support"))

    def test_crm_phones_keep_the_leading_zero_and_plus(self):
        for r in self.records:
            if r.source == "crm" and r.phone:
                digits = re.sub(r"[^\d+]", "", r.phone)
                self.assertTrue(digits.startswith(("0", "+")), f"{r.record_id}: {r.phone!r}")

    def test_truth_labels_some_records(self):
        truth = load_truth(DATA / "sample" / "truth.csv")
        ids = {r.record_id for r in self.records}
        self.assertTrue(truth and set(truth) <= ids)


if __name__ == "__main__":
    unittest.main()
