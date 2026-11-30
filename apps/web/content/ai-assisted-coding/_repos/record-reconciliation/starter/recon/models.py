"""The record types every stage passes around.

A PersonRecord is one row from one source system, with each value exactly as that system holds it. No stage
changes a PersonRecord: normalised values are computed from it when needed (see normalise.py), so the original
text is always there to show a person reviewing a pair.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date

SOURCES = ("crm", "billing", "support")
FIELDS = ("name", "email", "phone", "address")


@dataclass(frozen=True)
class PersonRecord:
    record_id: str    # "<source>:<id in that system>", unique across all sources
    source: str       # one of SOURCES
    name: str         # as the source wrote it; "" when missing
    email: str
    phone: str
    address: str      # one line, street then town; support records have none
    updated: date     # the day the source last changed this record


@dataclass(frozen=True)
class PairScore:
    a: str            # record ids
    b: str
    score: float
    decision: str     # "match", "review" or "no_match"
    why: str = ""     # a short reason a reviewer can read


@dataclass(frozen=True)
class ReviewItem:
    a: str            # record ids
    b: str
    score: float
    reason: str


@dataclass(frozen=True)
class CanonicalRecord:
    record_ids: tuple[str, ...]
    name: str | None
    email: str | None
    phone: str | None
    address: str | None
    provenance: dict[str, str | None] = field(default_factory=dict)   # field name -> record_id


@dataclass
class Result:
    groups: list[list[str]]             # record ids, one list per person
    canonical: list[CanonicalRecord]    # one per group
    review: list[ReviewItem]
    comparisons: int                    # pairs scored
