"""Part 3: choose which pairs to compare (blocking), then turn match decisions into groups."""
from __future__ import annotations

from collections import defaultdict
from itertools import combinations

from recon.models import PairScore, PersonRecord, ReviewItem
from recon.scoring import name_relation, normalised
from recon.unionfind import UnionFind


def _block_keys(record: PersonRecord) -> list[str]:
    n = normalised(record)
    return [f"{field}:{value}" for field, value in (("email", n.email), ("phone", n.phone), ("address", n.address))
            if value is not None]


def candidate_pairs(records: list[PersonRecord]):
    """Yield the pairs worth scoring: each unordered pair at most once, never a record with itself.

    Two records are compared only if they share a normalised email, phone or address. What this misses: a pair
    that shares none of the three, such as a support record with a mistyped email and no phone, and its CRM
    record. Blocking cannot propose a pair it has no key for; a key on the email's local part or on name plus
    town would win some of those back.
    """
    blocks: dict[str, list[int]] = defaultdict(list)
    for index, record in enumerate(records):
        for key in _block_keys(record):
            blocks[key].append(index)
    seen: set[tuple[int, int]] = set()
    for members in blocks.values():
        for i, j in combinations(members, 2):
            if (i, j) not in seen:
                seen.add((i, j))
                yield records[i], records[j]


def group_records(records: list[PersonRecord], scored: list[PairScore]) -> tuple[list[list[str]], list[ReviewItem]]:
    """Turn scored pairs into groups of record ids, one group per person, plus the review queue.

    Every record ends up in exactly one group: a person with one record is a group of one.

    Every match is applied: union-find makes the groups transitive, so a~b and b~c put a, b and c together.
    """
    sets = UnionFind(r.record_id for r in records)
    review = [ReviewItem(s.a, s.b, s.score, f"review band: {s.why}") for s in scored if s.decision == "review"]
    for s in scored:
        if s.decision == "match":
            sets.union(s.a, s.b)
    # A pair already joined through stronger links needs no decision from a person.
    review = [item for item in review if sets.find(item.a) != sets.find(item.b)]
    review.sort(key=lambda item: (-item.score, item.a, item.b))
    return sets.groups(), review
