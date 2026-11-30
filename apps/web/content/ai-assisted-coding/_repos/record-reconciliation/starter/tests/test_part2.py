import unittest

from recon import scoring
from recon.metrics import pair_metrics
from recon.scoring import score_pair
from tests.support import rec


class TestScoring(unittest.TestCase):
    def test_thresholds_leave_a_review_band(self):
        self.assertLess(scoring.REVIEW_THRESHOLD, scoring.MATCH_THRESHOLD)

    def test_same_person_written_two_ways_is_a_match(self):
        a = rec("crm:C-1", "Priya Raman", "Priya.Raman@example.org", "07700 900311", "8 Linden Rd, Harnley")
        b = rec("billing:AC-1", "Raman, Priya", " priya.raman@example.org", "+44 7700 900311", "8 Linden Road, Harnley")
        self.assertEqual(score_pair(a, b).decision, "match")

    def test_nothing_in_common_is_no_match(self):
        a = rec("crm:C-1", "Priya Raman", "priya.raman@example.org", "07700 900311", "8 Linden Rd, Harnley")
        b = rec("crm:C-2", "Oscar Lund", "oscar.lund@example.net", "07700 900812", "3 Weir Lane, Wenlow")
        self.assertEqual(score_pair(a, b).decision, "no_match")


class TestMetrics(unittest.TestCase):
    def test_one_right_pair_and_one_wrong_pair(self):
        truth = {"crm:C-1": "p1", "billing:AC-1": "p1", "crm:C-2": "p2"}
        groups = [["crm:C-1", "billing:AC-1", "crm:C-2"]]
        m = pair_metrics(groups, truth)
        self.assertAlmostEqual(m["precision"], 1 / 3)
        self.assertAlmostEqual(m["recall"], 1.0)


if __name__ == "__main__":
    unittest.main()
