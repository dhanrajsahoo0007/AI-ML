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

    Matches are applied strongest first. A match that would put two records with conflicting names into one group
    is not applied and goes to the review queue: "R. Hale" can match Robert on one email and Ruth on one phone,
    but Robert and Ruth must never end up as one person.
    """
    names = {r.record_id: normalised(r).name for r in records}
    sets = UnionFind(r.record_id for r in records)
    members = {r.record_id: [r.record_id] for r in records}   # root -> every record id in its set
    review = [ReviewItem(s.a, s.b, s.score, f"review band: {s.why}") for s in scored if s.decision == "review"]
    for s in sorted((s for s in scored if s.decision == "match"), key=lambda s: (-s.score, s.a, s.b)):
        root_a, root_b = sets.find(s.a), sets.find(s.b)
        if root_a == root_b:
            continue
        clash = next(((x, y) for x in members[root_a] for y in members[root_b]
                      if name_relation(names[x], names[y]) == "conflict"), None)
        if clash is not None:
            review.append(ReviewItem(s.a, s.b, s.score, f"would join {clash[0]} and {clash[1]}, whose names conflict"))
            continue
        sets.union(s.a, s.b)
        joined = members.pop(root_a) + members.pop(root_b)
        members[sets.find(s.a)] = joined
    # A pair already joined through stronger links needs no decision from a person.
    review = [item for item in review if sets.find(item.a) != sets.find(item.b)]
    review.sort(key=lambda item: (-item.score, item.a, item.b))
    return sets.groups(), review
