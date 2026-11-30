import numbers
import unittest

from recon import scoring
from recon.grouping import candidate_pairs
from recon.metrics import pair_metrics
from recon.scoring import score_pair
from checks.support import case, rec, sample_records

DECISIONS = {"match", "review", "no_match"}


def band(score):
    if score >= scoring.MATCH_THRESHOLD:
        return "match"
    if score >= scoring.REVIEW_THRESHOLD:
        return "review"
    return "no_match"


class TestScorePair(unittest.TestCase):
    def test_thresholds_are_numbers_with_a_band_between(self):
        self.assertIsInstance(scoring.MATCH_THRESHOLD, numbers.Real)
        self.assertIsInstance(scoring.REVIEW_THRESHOLD, numbers.Real)
        self.assertLess(scoring.REVIEW_THRESHOLD, scoring.MATCH_THRESHOLD)

    def test_same_person_in_three_formats_is_a_match(self):
        a = rec("crm:C-1", "HALE, Robert", "Robert.Hale@Example.net", '07700 900311', "14 Tarrant Rd, Wenlow")
        b = rec("billing:AC-1", "Robert Hale", "robert.hale@example.net", "+44 (0)7700 900311",
                "14 TARRANT ROAD, WENLOW")
        c = rec("support:U-1", "robert hale", "  ROBERT.HALE@EXAMPLE.NET ", "0044 7700 900311")
        for x, y in [(a, b), (a, c), (b, c)]:
            with case(pair=(x.record_id, y.record_id)):
                self.assertEqual(score_pair(x, y).decision, "match")

    def test_strangers_are_no_match(self):
        a = rec("crm:C-1", "Robert Hale", "robert.hale@example.net", "07700 900311", "14 Tarrant Rd, Wenlow")
        b = rec("crm:C-2", "Imogen Sato", "imogen.sato@example.org", "07700 900812", "3 Weir Lane, Harnley")
        self.assertEqual(score_pair(a, b).decision, "no_match")

    def test_one_shared_value_alone_is_never_a_match(self):
        base = rec("crm:C-1", "Robert Hale", "robert.hale@example.net", "020 7946 0110", "14 Tarrant Rd, Wenlow")
        others = {
            "office phone only": rec("crm:C-2", "Imogen Sato", "imogen.sato@example.org", "020 7946 0110",
                                     "3 Weir Lane, Harnley"),
            "address only": rec("billing:AC-2", "Imogen Sato", "imogen.sato@example.org", "07700 900812",
                                "14 Tarrant Road, Wenlow"),
            "name only": rec("billing:AC-3", "Robert Hale", "bob.h@example.com", "07700 900813",
                             "88 Rook Terrace, Pellbrook"),
            "family email, another first name": rec("support:U-3", "Ruth Hale", "robert.hale@example.net"),
        }
        for label, other in others.items():
            with case(shared=label):
                self.assertNotEqual(score_pair(base, other).decision, "match")

    def test_decision_follows_score_and_thresholds_and_is_symmetric(self):
        for a, b in candidate_pairs(list(sample_records())):
            s, t = score_pair(a, b), score_pair(b, a)
            with case(pair=(a.record_id, b.record_id), score=s.score, decision=s.decision):
                self.assertIn(s.decision, DECISIONS)
                self.assertEqual(s.decision, band(s.score))
                self.assertEqual({s.a, s.b}, {a.record_id, b.record_id})
                self.assertAlmostEqual(s.score, t.score)

    def test_some_sample_pairs_land_in_the_review_band(self):
        decisions = [score_pair(a, b).decision for a, b in candidate_pairs(list(sample_records()))]
        self.assertGreater(decisions.count("match"), 0)
        self.assertGreater(decisions.count("review"), 0, "no pair on data/sample is sent to a person")

    def test_the_review_band_is_not_everything(self):
        decisions = [score_pair(a, b).decision for a, b in candidate_pairs(list(sample_records()))]
        self.assertLess(decisions.count("review"), decisions.count("match"),
                        "more pairs go to a person than are decided")


class TestPairMetrics(unittest.TestCase):
    def test_precision_and_recall_over_pairs(self):
        truth = {"crm:C-1": "p1", "billing:AC-1": "p1", "support:U-1": "p1", "crm:C-2": "p2", "crm:C-3": "p3"}
        groups = [["crm:C-1", "billing:AC-1"], ["support:U-1", "crm:C-2"], ["crm:C-3"]]
        m = pair_metrics(groups, truth)
        self.assertAlmostEqual(m["precision"], 0.5)
        self.assertAlmostEqual(m["recall"], 1 / 3)
        self.assertEqual((m["true_positives"], m["false_positives"], m["false_negatives"]), (1, 1, 2))

    def test_merging_nobody_scores_zero_recall_not_high_accuracy(self):
        truth = {f"crm:C-{n}": f"p{n // 2}" for n in range(200)}
        m = pair_metrics([[record_id] for record_id in truth], truth)
        self.assertEqual(m["recall"], 0.0)
        self.assertEqual(m["false_negatives"], 100)
        self.assertEqual(m["precision"], 1.0)

    def test_unlabelled_records_do_not_count(self):
        truth = {"crm:C-1": "p1", "billing:AC-1": "p1"}
        m = pair_metrics([["crm:C-1", "billing:AC-1", "support:U-9", "crm:C-9"]], truth)
        self.assertEqual((m["precision"], m["recall"]), (1.0, 1.0))
        self.assertEqual(m["false_positives"], 0)

    def test_one_wrong_merge_of_two_big_groups(self):
        truth = {f"crm:C-{n}": ("a" if n < 3 else "b") for n in range(6)}
        m = pair_metrics([list(truth)], truth)
        self.assertEqual((m["true_positives"], m["false_positives"]), (6, 9))
        self.assertAlmostEqual(m["precision"], 6 / 15)


if __name__ == "__main__":
    unittest.main()
