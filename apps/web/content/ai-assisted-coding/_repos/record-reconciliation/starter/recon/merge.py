"""Part 4: one canonical record per group, and where each value came from."""
from __future__ import annotations

from recon.models import FIELDS, CanonicalRecord, PersonRecord

# Our staff type billing and CRM records. Customers type support records themselves.
TRUSTED_SOURCES = {"billing", "crm"}


def merge_group(records: list[PersonRecord]) -> CanonicalRecord:
    """The canonical record for one person, built from all of that person's records.

    For each of FIELDS: a trusted source first, then the most recent, then the value most records agree on.
    provenance says which record each value came from.
    """
    raise NotImplementedError("Part 4")
