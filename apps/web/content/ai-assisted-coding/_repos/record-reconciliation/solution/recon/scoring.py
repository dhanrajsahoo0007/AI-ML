"""Part 2: score a pair of records.

score_pair compares two records field by field, on normalised values, and turns what agrees and what disagrees
into one number. Two thresholds split that number into three decisions:

    score >= MATCH_THRESHOLD                       "match"      the records are merged
    REVIEW_THRESHOLD <= score < MATCH_THRESHOLD    "review"     a person decides
    score < REVIEW_THRESHOLD                       "no_match"

Why these thresholds (data/sample/truth.csv, pairs of labelled records, measured on the final groups):
- MATCH 6.0: precision 0.990, recall 0.884. Lowering it to 4.5 keeps 0.990 on the sample and lifts recall to
  0.916, but the pairs it adds rest on one shared phone and an initial, which is what a household looks like.
  Four labelled pairs are too few to trust, so those go to a person. At 7.0 recall falls to 0.693: support
  records that carry only a name and an email stop matching.
- REVIEW 4.0: the band holds pairs with one agreement and nothing strong against them. On the sample each of
  the six labelled pairs in it is two records of one person, and the queue is 15 pairs for 371 records.
  Lowering it to 3.0 adds four labelled pairs, each two different people.
- Pair decisions alone are only 0.960 precise at 6.0. The conflict check in grouping refuses most of the wrong
  ones (a shared family inbox plus a matching initial), so precision is measured on groups, not on pairs.
A wrong merge costs more than a missed one, so the match threshold sits where precision is safe, not where the
two kinds of error balance.
"""
from __future__ import annotations

from functools import lru_cache
from typing import NamedTuple

from recon.models import PairScore, PersonRecord
from recon.normalise import normalise_address, normalise_email, normalise_name, normalise_phone

MATCH_THRESHOLD = 6.0
REVIEW_THRESHOLD = 4.0

# (agree, disagree) for each contact field. A value missing on either side adds nothing. Disagreeing costs
# little: people own several emails and phones, and move house.
WEIGHTS = {
    "email": (5.0, -0.5),     # nearly unique to one person, unless it is a family inbox
    "phone": (3.0, -0.5),     # households share landlines, offices share switchboards
    "address": (3.0, -0.5),   # households share it
}
# A name conflict outweighs every contact field a household can share (5 + 3 + 3 = 11 > 8 + 3).
NAME_WEIGHTS = {"exact": 4.0, "compatible": 2.0, "conflict": -8.0, "missing": 0.0}


class Normalised(NamedTuple):
    name: tuple[str, ...] | None
    email: str | None
    phone: str | None
    address: str | None


@lru_cache(maxsize=None)
def normalised(record: PersonRecord) -> Normalised:
    """Each record is normalised once, however many pairs it is in."""
    name = normalise_name(record.name)
    return Normalised(tuple(name.split()) if name else None, normalise_email(record.email),
                      normalise_phone(record.phone), normalise_address(record.address))


def _loosely_equal(p: str, q: str) -> bool:
    """An initial matches a name with that first letter; a long name matches itself with one letter mistyped."""
    if len(p) == 1 or len(q) == 1:
        return p[0] == q[0]
    return len(p) == len(q) >= 6 and p[0] == q[0] and sum(c != d for c, d in zip(p, q)) == 1


def name_relation(x: tuple[str, ...] | None, y: tuple[str, ...] | None) -> str:
    """'exact', 'compatible', 'conflict' or 'missing' for two names as token tuples.

    Compatible: every token of the shorter name pairs with a different token of the longer one, at least one pair
    is a full word, and the rest are initials or one-letter typos. ("hale", "r") is compatible with
    ("hale", "robert") and with ("hale", "ruth"); those two conflict with each other.
    """
    if not x or not y:
        return "missing"
    if x == y:
        return "exact"
    short, long_ = sorted((x, y), key=lambda t: (len(t), t))
    short, rest = list(short), list(long_)
    anchored = False
    for token in list(short):
        if len(token) > 1 and token in rest:
            rest.remove(token)
            short.remove(token)
            anchored = True
    for token in short:
        partner = next((t for t in rest if _loosely_equal(token, t)), None)
        if partner is None:
            return "conflict"
        rest.remove(partner)
    return "compatible" if anchored else "conflict"


def score_pair(a: PersonRecord, b: PersonRecord) -> PairScore:
    x, y = normalised(a), normalised(b)
    score, why = 0.0, []
    for field, (agree, disagree) in WEIGHTS.items():
        u, v = getattr(x, field), getattr(y, field)
        if u is None or v is None:
            continue
        if u == v:
            score += agree
            why.append(f"same {field}")
        else:
            score += disagree
    relation = name_relation(x.name, y.name)
    score += NAME_WEIGHTS[relation]
    why.append(f"names {relation}")
    if score >= MATCH_THRESHOLD:
        decision = "match"
    elif score >= REVIEW_THRESHOLD:
        decision = "review"
    else:
        decision = "no_match"
    return PairScore(a.record_id, b.record_id, score, decision, ", ".join(why))
