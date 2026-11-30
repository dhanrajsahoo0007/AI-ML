import csv
import io
import tempfile
import unittest
from pathlib import Path

from recon.merge import merge_group
from recon.normalise import normalise_address, normalise_email, normalise_name, normalise_phone
from recon.pipeline import main
from checks.support import (DATA, FIELDS, TRUSTED, case, precision_recall, rec, sample_records, sample_result,
                            sample_truth)

NORMALISE = {"name": normalise_name, "email": normalise_email, "phone": normalise_phone, "address": normalise_address}


class TestPrecedence(unittest.TestCase):
    def test_a_trusted_source_beats_a_newer_support_record(self):
        person = merge_group([
            rec("support:U-1", email="robert.h@example.com", updated="2026-11-01"),
            rec("crm:C-1", email="robert.hale@example.net", updated="2026-01-05"),
        ])
        self.assertEqual((person.email, person.provenance["email"]), ("robert.hale@example.net", "crm:C-1"))

    def test_the_most_recent_trusted_record_wins(self):
        person = merge_group([
            rec("crm:C-1", email="robert.hale@example.net", updated="2026-01-05"),
            rec("billing:AC-1", email="rhale@example.org", updated="2026-06-01"),
        ])
        self.assertEqual((person.email, person.provenance["email"]), ("rhale@example.org", "billing:AC-1"))

    def test_recency_does_not_depend_on_the_order_of_records(self):
        person = merge_group([
            rec("billing:AC-1", email="rhale@example.org", updated="2026-01-05"),
            rec("crm:C-1", email="robert.hale@example.net", updated="2026-06-01"),
            rec("support:U-1", email="robert.h@example.com", updated="2026-02-01"),
        ])
        self.assertEqual((person.email, person.provenance["email"]), ("robert.hale@example.net", "crm:C-1"))

    def test_a_same_day_tie_goes_to_the_value_most_records_hold(self):
        person = merge_group([
            rec("crm:C-1", email="robert.hale@example.net", updated="2026-06-01"),
            rec("billing:AC-1", email="rhale@example.org", updated="2026-06-01"),
            rec("support:U-1", email="RHale@example.org ", updated="2025-01-01"),
        ])
        self.assertEqual((person.email, person.provenance["email"]), ("rhale@example.org", "billing:AC-1"))

    def test_majority_counts_normalised_values(self):
        person = merge_group([
            rec("billing:AC-1", name="Rob Hale", updated="2026-06-01"),
            rec("crm:C-1", name="Robert  Hale", updated="2026-06-01"),
            rec("support:U-1", name="HALE, Robert", updated="2024-01-01"),
        ])
        self.assertEqual((person.name, person.provenance["name"]), ("Robert Hale", "crm:C-1"))

    def test_a_tie_with_no_majority_goes_to_the_smallest_record_id(self):
        person = merge_group([
            rec("crm:C-1", email="robert.hale@example.net", updated="2026-06-01"),
            rec("billing:AC-9", email="rhale@example.org", updated="2026-06-01"),
        ])
        self.assertEqual((person.email, person.provenance["email"]), ("rhale@example.org", "billing:AC-9"))

    def test_an_empty_value_never_wins(self):
        person = merge_group([
            rec("crm:C-1", phone="07700 900311", updated="2025-02-01"),
            rec("billing:AC-1", phone="", updated="2026-06-01"),
            rec("support:U-1", phone="n/a", updated="2026-07-01"),
        ])
        self.assertEqual((person.phone, person.provenance["phone"]), ("+447700900311", "crm:C-1"))

    def test_support_fills_a_field_no_trusted_record_has(self):
        person = merge_group([
            rec("billing:AC-1", "Robert Hale", updated="2026-06-01"),
            rec("support:U-1", "R. Hale", phone="+44 (0)20 7946 0377", updated="2025-01-01"),
        ])
        self.assertEqual((person.phone, person.provenance["phone"]), ("+442079460377", "support:U-1"))

    def test_each_field_is_decided_on_its_own(self):
        person = merge_group([
            rec("crm:C-1", "Robert Hale", "robert.hale@example.net", "07700 900311", "14 Tarrant Rd, Wenlow",
                updated="2026-08-01"),
            rec("billing:AC-1", "Robert J Hale", "", "", "9 Quarry Lane, Harnley", updated="2026-09-01"),
        ])
        self.assertEqual(person.provenance, {"name": "billing:AC-1", "email": "crm:C-1", "phone": "crm:C-1",
                                             "address": "billing:AC-1"})

    def test_values_are_shown_the_agreed_way(self):
        person = merge_group([rec("billing:AC-1", "  Robert   Hale ", " Robert.Hale@Example.NET ",
                                  "+44 (0)20 7946 0377", "14  Tarrant Rd,  Wenlow")])
        self.assertEqual((person.name, person.email, person.phone, person.address),
                         ("Robert Hale", "robert.hale@example.net", "+442079460377", "14 Tarrant Rd, Wenlow"))

    def test_a_field_nobody_has_is_none(self):
        person = merge_group([rec("support:U-1", "R. Hale", "r.hale@example.org")])
        self.assertEqual((person.address, person.provenance["address"]), (None, None))
        self.assertEqual((person.phone, person.provenance["phone"]), (None, None))
        self.assertEqual(tuple(person.record_ids), ("support:U-1",))


class TestSampleCanonical(unittest.TestCase):
    def test_one_canonical_record_per_group(self):
        result = sample_result()
        self.assertEqual(len(result.canonical), len(result.groups))
        self.assertEqual(sorted(sorted(c.record_ids) for c in result.canonical),
                         sorted(sorted(g) for g in result.groups))

    def test_provenance_follows_the_rule_for_every_field(self):
        by_id = {r.record_id: r for r in sample_records()}
        for person in sample_result().canonical:
            members = [by_id[i] for i in person.record_ids]
            for field in FIELDS:
                normalise = NORMALISE[field]
                held = [r for r in members if normalise(getattr(r, field)) is not None]
                source_id = person.provenance.get(field)
                with case(person=person.record_ids, field=field, provenance=source_id):
                    if not held:
                        self.assertIsNone(getattr(person, field))
                        self.assertIsNone(source_id)
                        continue
                    self.assertIn(source_id, person.record_ids)
                    winner = by_id[source_id]
                    self.assertEqual(normalise(getattr(winner, field)), normalise(getattr(person, field)))
                    tier = [r for r in held if r.source in TRUSTED] or held
                    self.assertIn(winner, tier, "a support value won over a trusted one")
                    self.assertEqual(winner.updated, max(r.updated for r in tier), "an older value won")


class TestCommandLine(unittest.TestCase):
    def test_summary_files_and_metrics(self):
        with tempfile.TemporaryDirectory() as folder:
            out = io.StringIO()
            code = main([str(DATA / "sample"), "--truth", str(DATA / "sample" / "truth.csv"), "--out", folder], out=out)
            self.assertEqual(code, 0)
            lines = dict(line.split("=", 1) for line in out.getvalue().splitlines() if "=" in line)
            for key in ("records", "comparisons", "groups", "review", "precision", "recall"):
                self.assertIn(key, lines, f"the summary has no {key}= line")
            result = sample_result()
            self.assertEqual(int(lines["records"]), len(sample_records()))
            self.assertEqual(int(lines["groups"]), len(result.groups))
            self.assertEqual(int(lines["review"]), len(result.review))
            precision, recall = precision_recall(result.groups, sample_truth())
            self.assertAlmostEqual(float(lines["precision"]), precision, places=3)
            self.assertAlmostEqual(float(lines["recall"]), recall, places=3)
            with open(Path(folder) / "canonical.csv", newline="", encoding="utf-8") as f:
                rows = list(csv.DictReader(f))
            self.assertEqual(len(rows), len(result.groups))
            self.assertTrue({"email", "email_from", "records"} <= set(rows[0]))
            with open(Path(folder) / "review.csv", newline="", encoding="utf-8") as f:
                self.assertEqual(len(list(csv.DictReader(f))), len(result.review))


if __name__ == "__main__":
    unittest.main()
