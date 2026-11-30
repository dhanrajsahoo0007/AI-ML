"""Part 2: how good is the matching? Measured against the hand-labelled data/sample/truth.csv."""
from __future__ import annotations


def pair_metrics(groups, truth: dict[str, str]) -> dict:
    """Compare predicted groups with the labelled truth.

    groups: an iterable of iterables of record ids, one per predicted person.
    truth: record_id -> person label, for the labelled records only.
    """
    raise NotImplementedError("Part 2")
