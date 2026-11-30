"""Part 2: score a pair of records.

score_pair compares two records field by field, on normalised values, and turns what agrees and what disagrees
into one number. Two thresholds split that number into three decisions:

    score >= MATCH_THRESHOLD                       "match"      the records are merged
    REVIEW_THRESHOLD <= score < MATCH_THRESHOLD    "review"     a person decides
    score < REVIEW_THRESHOLD                       "no_match"

Choose both thresholds from data/sample/truth.csv and write down why you chose them.
"""
from __future__ import annotations

from recon.models import PairScore, PersonRecord

MATCH_THRESHOLD = 0.0    # TODO: choose from the labelled sample
REVIEW_THRESHOLD = 0.0   # TODO: choose from the labelled sample


def score_pair(a: PersonRecord, b: PersonRecord) -> PairScore:
    raise NotImplementedError("Part 2")
