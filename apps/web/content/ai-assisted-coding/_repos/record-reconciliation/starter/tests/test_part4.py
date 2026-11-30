import unittest

from recon.merge import merge_group
from tests.support import rec


class TestMerge(unittest.TestCase):
    def test_billing_beats_support(self):
        records = [
            rec("billing:AC-1", "Priya Raman", "priya.raman@example.org", updated="2026-03-01"),
            rec("support:U-1", "P. Raman", "p.raman@example.net", updated="2026-09-14"),
        ]
        person = merge_group(records)
        self.assertEqual(person.email, "priya.raman@example.org")
        self.assertEqual(person.provenance["email"], "billing:AC-1")

    def test_every_record_is_listed(self):
        records = [rec("billing:AC-1", "Priya Raman"), rec("support:U-1", "P. Raman")]
        self.assertEqual(set(merge_group(records).record_ids), {"billing:AC-1", "support:U-1"})


if __name__ == "__main__":
    unittest.main()
