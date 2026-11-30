"""Part 3: choose which pairs to compare (blocking), then turn match decisions into groups."""
from __future__ import annotations

from recon.models import PairScore, PersonRecord, ReviewItem
from recon.unionfind import UnionFind


def candidate_pairs(records: list[PersonRecord]):
    """Yield the pairs worth scoring: each unordered pair at most once, never a record with itself.

    data/medium is too big to score every pair, and next year's file is ten times bigger.
    """
    raise NotImplementedError("Part 3")


def group_records(records: list[PersonRecord], scored: list[PairScore]) -> tuple[list[list[str]], list[ReviewItem]]:
    """Turn scored pairs into groups of record ids, one group per person, plus the review queue.

    Every record ends up in exactly one group: a person with one record is a group of one.
    """
    raise NotImplementedError("Part 3")
