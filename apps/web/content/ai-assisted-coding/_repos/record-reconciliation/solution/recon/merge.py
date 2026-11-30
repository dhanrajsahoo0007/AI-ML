"""Part 4: one canonical record per group, and where each value came from."""
from __future__ import annotations

from collections import Counter

from recon.models import FIELDS, CanonicalRecord, PersonRecord
from recon.normalise import normalise_address, normalise_email, normalise_name, normalise_phone

# Our staff type billing and CRM records. Customers type support records themselves.
TRUSTED_SOURCES = {"billing", "crm"}

NORMALISERS = {"name": normalise_name, "email": normalise_email, "phone": normalise_phone,
               "address": normalise_address}
SHOWN_AS_WRITTEN = {"name", "address"}   # email and phone are shown normalised


def merge_group(records: list[PersonRecord]) -> CanonicalRecord:
    """The canonical record for one person, built from all of that person's records.

    For each of FIELDS: a trusted source first, then the most recent, then the value most records agree on.
    provenance says which record each value came from.

    Per field, among records that hold a usable value:
      1. keep the trusted ones if there are any (a newer support value never beats billing or the CRM);
      2. keep the ones updated on the latest day;
      3. take the value held by the most records in the whole group; still tied, the smallest record id.
    """
    records = list(records)
    values: dict[str, str | None] = {}
    provenance: dict[str, str | None] = {}
    for field in FIELDS:
        normalise = NORMALISERS[field]
        held = [(r, value) for r in records if (value := normalise(getattr(r, field))) is not None]
        if not held:
            values[field] = provenance[field] = None
            continue
        tier = [(r, v) for r, v in held if r.source in TRUSTED_SOURCES] or held
        latest = max(r.updated for r, _ in tier)
        newest = [(r, v) for r, v in tier if r.updated == latest]
        votes = Counter(v for _, v in held)
        record, value = min(newest, key=lambda rv: (-votes[rv[1]], rv[0].record_id))
        provenance[field] = record.record_id
        values[field] = " ".join(getattr(record, field).split()) if field in SHOWN_AS_WRITTEN else value
    return CanonicalRecord(record_ids=tuple(sorted(r.record_id for r in records)), provenance=provenance, **values)
