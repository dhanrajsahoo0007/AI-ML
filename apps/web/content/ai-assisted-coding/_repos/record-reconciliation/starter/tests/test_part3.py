import unittest

from recon.grouping import candidate_pairs
from recon.pipeline import run
from tests.support import rec


class TestGrouping(unittest.TestCase):
    def test_records_sharing_an_email_are_compared(self):
        a = rec("crm:C-1", "Priya Raman", "priya.raman@example.org")
        b = rec("support:U-1", "priya raman", " Priya.Raman@example.org ")
        pairs = {frozenset((x.record_id, y.record_id)) for x, y in candidate_pairs([a, b])}
        self.assertIn(frozenset(("crm:C-1", "support:U-1")), pairs)

    def test_one_person_two_records_one_group(self):
        a = rec("crm:C-1", "Priya Raman", "priya.raman@example.org", "07700 900311", "8 Linden Rd, Harnley")
        b = rec("billing:AC-1", "Priya Raman", "priya.raman@example.org", "07700 900311", "8 Linden Road, Harnley")
        c = rec("crm:C-2", "Oscar Lund", "oscar.lund@example.net", "07700 900812", "3 Weir Lane, Wenlow")
        groups = sorted(sorted(g) for g in run([a, b, c]).groups)
        self.assertEqual(groups, [["billing:AC-1", "crm:C-1"], ["crm:C-2"]])


if __name__ == "__main__":
    unittest.main()
