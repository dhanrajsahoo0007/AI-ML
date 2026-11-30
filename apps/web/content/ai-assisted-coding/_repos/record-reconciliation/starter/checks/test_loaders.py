import csv
import re
import tempfile
import unittest
from datetime import date
from pathlib import Path

from recon.loaders import load_billing, load_crm, load_support
from checks.support import sample_records

CRM_HEADER = ["contact_id", "full_name", "email", "phone", "address", "updated"]


def digits_and_plus(text):
    return re.sub(r"[^\d+]", "", text)


class TestCrmLoader(unittest.TestCase):
    def load(self, phones):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "crm.csv"
            with open(path, "w", newline="", encoding="utf-8") as f:
                w = csv.writer(f)
                w.writerow(CRM_HEADER)
                for n, phone in enumerate(phones, start=1):
                    w.writerow([f"C-{n}", "Test Person", "", phone, "", "2026-05-01"])
            return [r.phone for r in load_crm(path)]

    def test_spreadsheet_guard_is_removed_and_the_zero_kept(self):
        phones = self.load(['="07700 900461"', '="020 7946 0462"'])
        self.assertEqual([digits_and_plus(p) for p in phones], ["07700900461", "02079460462"])
        self.assertFalse(any("=" in p or '"' in p for p in phones), phones)

    def test_plus_and_country_code_are_kept(self):
        phones = self.load(["+44 7700 900463", "+1 (415) 555-0163"])
        self.assertEqual([digits_and_plus(p) for p in phones], ["+447700900463", "+14155550163"])

    def test_an_empty_phone_stays_empty(self):
        self.assertEqual(self.load([""]), [""])

    def test_every_sample_crm_phone_keeps_its_prefix(self):
        with open(Path(__file__).resolve().parent.parent / "data" / "sample" / "crm.csv", encoding="utf-8") as f:
            raw = {f"crm:{row['contact_id']}": row["phone"] for row in csv.DictReader(f)}
        for r in sample_records():
            if r.source == "crm" and raw[r.record_id]:
                written = raw[r.record_id].removeprefix('="').removesuffix('"')
                self.assertEqual(digits_and_plus(r.phone), digits_and_plus(written), r.record_id)


class TestOtherLoaders(unittest.TestCase):
    def test_billing_joins_name_and_address_and_reads_day_first_dates(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "billing.csv"
            path.write_text(
                "account_no,first_name,last_name,email,phone,address_line,town,last_changed\n"
                "AC-1,Priya,Raman,p@example.org,07700 900311,8 Linden Rd,Harnley,03/11/2026\n", encoding="utf-8")
            (r,) = load_billing(path)
        self.assertEqual((r.record_id, r.source, r.name, r.address), ("billing:AC-1", "billing", "Priya Raman",
                                                                     "8 Linden Rd, Harnley"))
        self.assertEqual(r.updated, date(2026, 11, 3))

    def test_support_keeps_values_as_written(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "support.jsonl"
            path.write_text('{"requester_id": "U-1", "name": "R. Hale", "email": " R.Hale@Example.net\\n", '
                            '"updated_at": "2026-02-03T23:59:00Z"}\n', encoding="utf-8")
            (r,) = load_support(path)
        self.assertEqual((r.record_id, r.email, r.phone, r.address), ("support:U-1", " R.Hale@Example.net\n", "", ""))
        self.assertEqual(r.updated, date(2026, 2, 3))


if __name__ == "__main__":
    unittest.main()
