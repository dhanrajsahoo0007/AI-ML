import json
import subprocess
import sys
import unittest

from recon.grouping import candidate_pairs
from recon.loaders import load_sources
from recon.pipeline import run
from checks.support import (DATA, MAX_GROUP_SIZE, MAX_PAIRS_MEDIUM, MAX_SECONDS_MEDIUM, PRECISION_FLOOR, RECALL_FLOOR,
                            RECORDS_PER_REVIEW_PAIR, ROOT, count_up_to, group_of, precision_recall, rec,
                            sample_records, sample_result, sample_truth)

HOUSE = "14 Tarrant Rd, Wenlow"


class TestBlocking(unittest.TestCase):
    def test_pairs_are_distinct_and_never_a_record_with_itself(self):
        records = list(sample_records())
        seen = set()
        for a, b in candidate_pairs(records):
            self.assertNotEqual(a.record_id, b.record_id)
            key = frozenset((a.record_id, b.record_id))
            self.assertNotIn(key, seen, f"pair proposed twice: {sorted(key)}")
            seen.add(key)

    def test_records_sharing_a_phone_or_an_address_are_compared(self):
        a = rec("crm:C-1", "Robert Hale", "robert.hale@example.net", "07700 900311", HOUSE)
        b = rec("billing:AC-1", "Robert Hale", "rob@example.com", "+44 7700 900311", "")
        c = rec("billing:AC-2", "Robert Hale", "bob@example.org", "", "14 Tarrant Road, Wenlow")
        pairs = {frozenset((x.record_id, y.record_id)) for x, y in candidate_pairs([a, b, c])}
        self.assertIn(frozenset(("crm:C-1", "billing:AC-1")), pairs)
        self.assertIn(frozenset(("crm:C-1", "billing:AC-2")), pairs)

    def test_medium_is_not_compared_all_pairs(self):
        records = load_sources(DATA / "medium")
        n = count_up_to(candidate_pairs(records), MAX_PAIRS_MEDIUM)
        self.assertLessEqual(n, MAX_PAIRS_MEDIUM, f"blocking proposed more than {MAX_PAIRS_MEDIUM} pairs for "
                                                  f"{len(records)} records")


class TestWeakLinks(unittest.TestCase):
    def test_an_initial_cannot_bridge_two_different_people(self):
        family = dict(email="hale.family@example.net", phone="020 7946 0377")
        robert = rec("crm:C-1", "Robert Hale", address=HOUSE, updated="2026-02-01", **family)
        ticket = rec("support:U-1", "R. Hale", updated="2026-03-01", **family)
        ruth = rec("billing:AC-1", "Ruth Hale", address=HOUSE, updated="2026-04-01", **family)
        for order in ([robert, ticket, ruth], [ruth, ticket, robert], [ticket, robert, ruth]):
            groups = run(order).groups
            self.assertNotIn("billing:AC-1", group_of(groups, "crm:C-1"),
                             f"Robert and Ruth merged through 'R. Hale' (input order {[r.record_id for r in order]})")

    def test_two_initials_cannot_chain_three_people(self):
        family = dict(email="the.hales@example.org", phone="0161 496 0377")
        robert = rec("crm:C-1", "Robert Hale", address=HOUSE, **family)
        r1 = rec("support:U-1", "R. Hale", **family)
        ruth = rec("billing:AC-1", "Ruth Hale", address=HOUSE, **family)
        r2 = rec("support:U-2", "R Hale", **family)
        rhys = rec("crm:C-2", "Rhys Hale", address=HOUSE, **family)
        groups = run([robert, r1, ruth, r2, rhys]).groups
        people = ["crm:C-1", "billing:AC-1", "crm:C-2"]
        for i, x in enumerate(people):
            for y in people[i + 1:]:
                self.assertNotIn(y, group_of(groups, x), f"{x} and {y} merged")

    def test_office_phone_then_family_email_keeps_strangers_apart(self):
        tom = rec("crm:C-1", "Tom Reyes", "tom.reyes@harlow-venn.example", "020 7946 0110")
        jo = rec("support:U-1", "Jo Whitfield", "whitfields@example.org", "020 7946 0110")
        sam = rec("billing:AC-1", "Sam Whitfield", "whitfields@example.org", "07700 900512", "9 Quarry Ln, Harnley")
        groups = run([tom, jo, sam]).groups
        self.assertEqual(sorted(len(g) for g in groups), [1, 1, 1], f"strangers merged: {groups}")

    def test_the_refused_link_reaches_the_review_queue(self):
        family = dict(email="hale.family@example.net", phone="020 7946 0377")
        robert = rec("crm:C-1", "Robert Hale", address=HOUSE, **family)
        ticket = rec("support:U-1", "R. Hale", **family)
        ruth = rec("billing:AC-1", "Ruth Hale", address=HOUSE, **family)
        result = run([robert, ticket, ruth])
        queued = {frozenset((item.a, item.b)) for item in result.review}
        self.assertTrue(queued & {frozenset(("crm:C-1", "support:U-1")), frozenset(("billing:AC-1", "support:U-1"))}
                        or len(group_of(result.groups, "support:U-1")) == 1,
                        "the ticket that could be Robert or Ruth is neither grouped alone nor sent for review")


class TestSamplePipeline(unittest.TestCase):
    def test_every_record_in_exactly_one_group(self):
        ids = [record_id for group in sample_result().groups for record_id in group]
        self.assertEqual(sorted(ids), sorted(r.record_id for r in sample_records()))

    def test_precision_floor(self):
        precision, recall = precision_recall(sample_result().groups, sample_truth())
        self.assertGreaterEqual(precision, PRECISION_FLOOR, f"precision {precision:.4f}, recall {recall:.4f}")

    def test_recall_floor(self):
        precision, recall = precision_recall(sample_result().groups, sample_truth())
        self.assertGreaterEqual(recall, RECALL_FLOOR, f"precision {precision:.4f}, recall {recall:.4f}")

    def test_review_queue_is_neither_empty_nor_everything(self):
        result, n = sample_result(), len(sample_records())
        self.assertGreaterEqual(len(result.review), 1, "nobody is asked to review anything")
        self.assertLessEqual(len(result.review), n // RECORDS_PER_REVIEW_PAIR, f"{len(result.review)} review pairs")
        ids = {r.record_id for r in sample_records()}
        for item in result.review:
            self.assertTrue({item.a, item.b} <= ids and item.a != item.b, item)


MEDIUM_SCRIPT = r"""
import json, sys, time
sys.path.insert(0, ".")
from recon.loaders import load_sources
from recon.pipeline import run
records = load_sources("data/medium")
t0 = time.perf_counter()
result = run(records)
seconds = time.perf_counter() - t0
ids = [record_id for group in result.groups for record_id in group]
print("@@" + json.dumps({"seconds": seconds, "records": len(records), "comparisons": result.comparisons,
                         "ids": len(ids), "distinct": len(set(ids)), "all": set(ids) == {r.record_id for r in records},
                         "largest": max(len(group) for group in result.groups), "review": len(result.review),
                         "canonical": len(result.canonical), "groups": len(result.groups)}))
"""


class TestMediumPipeline(unittest.TestCase):
    """data/medium runs once, in a child process with a time limit, so a pipeline that compares all pairs fails
    here instead of hanging the suite."""

    @classmethod
    def setUpClass(cls):
        cls.stats, cls.why = None, None
        try:
            n = count_up_to(candidate_pairs(load_sources(DATA / "medium")), MAX_PAIRS_MEDIUM)
            if n > MAX_PAIRS_MEDIUM:
                cls.why = f"blocking proposes more than {MAX_PAIRS_MEDIUM} pairs, so the run was not attempted"
                return
            proc = subprocess.run([sys.executable, "-I", "-c", MEDIUM_SCRIPT], cwd=ROOT, capture_output=True,
                                  text=True, timeout=MAX_SECONDS_MEDIUM + 10)
            lines = [line for line in proc.stdout.splitlines() if line.startswith("@@")]
            if proc.returncode != 0 or not lines:
                cls.why = f"run(data/medium) failed:\n{proc.stderr[-1500:]}"
                return
            cls.stats = json.loads(lines[-1][2:])
        except subprocess.TimeoutExpired:
            cls.why = f"run(data/medium) did not finish in {MAX_SECONDS_MEDIUM + 10} seconds"
        except Exception as exc:  # report it in every test below, not as a class error
            cls.why = f"{type(exc).__name__}: {exc}"

    def stat(self, key):
        if self.stats is None:
            self.fail(self.why)
        return self.stats[key]

    def test_finishes_in_time(self):
        self.assertLess(self.stat("seconds"), MAX_SECONDS_MEDIUM)

    def test_scores_a_bounded_number_of_pairs(self):
        self.assertLessEqual(self.stat("comparisons"), MAX_PAIRS_MEDIUM)

    def test_every_record_in_exactly_one_group(self):
        self.assertTrue(self.stat("all"))
        self.assertEqual(self.stat("ids"), self.stat("records"))
        self.assertEqual(self.stat("distinct"), self.stat("records"))
        self.assertEqual(self.stat("canonical"), self.stat("groups"))

    def test_no_giant_group(self):
        self.assertLessEqual(self.stat("largest"), MAX_GROUP_SIZE)

    def test_review_queue_is_neither_empty_nor_everything(self):
        self.assertGreaterEqual(self.stat("review"), 1)
        self.assertLessEqual(self.stat("review"), self.stat("records") // RECORDS_PER_REVIEW_PAIR)


if __name__ == "__main__":
    unittest.main()
