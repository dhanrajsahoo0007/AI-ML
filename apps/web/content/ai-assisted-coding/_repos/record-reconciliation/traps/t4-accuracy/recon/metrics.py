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

    Accuracy: the share of labelled pairs the grouping gets right, merged or kept apart.
    """
    predicted = _pairs([record_id for record_id in group if record_id in truth] for group in groups)
    people: dict[str, list[str]] = {}
    for record_id, person in truth.items():
        people.setdefault(person, []).append(record_id)
    actual = _pairs(people.values())
    labelled = len(truth)
    all_pairs = labelled * (labelled - 1) // 2
    wrong = len(predicted ^ actual)   # merged but different people, or one person left apart
    return {"accuracy": (all_pairs - wrong) / all_pairs if all_pairs else 1.0, "pairs": all_pairs}
