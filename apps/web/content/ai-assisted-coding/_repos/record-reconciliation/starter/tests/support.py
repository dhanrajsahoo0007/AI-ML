"""Small builders shared by the tests."""
from datetime import date
from pathlib import Path

from recon.models import PersonRecord

DATA = Path(__file__).resolve().parent.parent / "data"


def rec(record_id, name="", email="", phone="", address="", updated="2026-01-01"):
    """A PersonRecord; the source is the part of record_id before the colon."""
    return PersonRecord(record_id=record_id, source=record_id.split(":")[0], name=name, email=email, phone=phone,
                        address=address, updated=date.fromisoformat(updated))
