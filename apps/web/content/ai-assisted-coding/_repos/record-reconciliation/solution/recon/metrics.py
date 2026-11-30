"""Part 2: how good is the matching? Measured against the hand-labelled data/sample/truth.csv."""
from __future__ import annotations

from itertools import combinations


def _pairs(id_lists) -> set[tuple[str, str]]:
    out = set()
    for ids in id_lists:
        out.update(combinations(sorted(set(ids)), 2))
    return out


def pair_metrics(groups, truth: dict[str, str]) -> dict:
    """Compare predicted groups with the labelled truth, over pairs of labelled records.

    groups: an iterable of iterables of record ids, one per predicted person.
    truth: record_id -> person label, for the labelled records only.

    Not accuracy: almost every pair of records is two different people, so a matcher that merges nobody is right
    about 99% of pairs. Precision asks how many merged pairs are real; recall asks how many real pairs we merged.
    """
    predicted = _pairs([record_id for record_id in group if record_id in truth] for group in groups)
    people: dict[str, list[str]] = {}
    for record_id, person in truth.items():
        people.setdefault(person, []).append(record_id)
    actual = _pairs(people.values())
    tp, fp, fn = len(predicted & actual), len(predicted - actual), len(actual - predicted)
    return {
        "precision": tp / (tp + fp) if tp + fp else 1.0,
        "recall": tp / (tp + fn) if tp + fn else 1.0,
        "true_positives": tp,
        "false_positives": fp,
        "false_negatives": fn,
    }
