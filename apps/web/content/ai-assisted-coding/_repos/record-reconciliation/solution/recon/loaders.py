"""Read the three exports and the truth file into PersonRecords.

Loaders map each system's columns onto PersonRecord and parse its dates. They do not clean values: case, spaces
and formats stay as the file has them. Cleaning is normalise.py's job, and its tests need the raw text.
"""
from __future__ import annotations

import csv
import json
from datetime import date, datetime
from pathlib import Path

from recon.models import PersonRecord

CRM_COLUMNS = ("contact_id", "full_name", "email", "phone", "address", "updated")
BILLING_COLUMNS = ("account_no", "first_name", "last_name", "email", "phone", "address_line", "town", "last_changed")
SUPPORT_KEYS = ("requester_id", "updated_at")


def _rows(f, path, columns):
    """csv.DictReader over f, after checking the header has every column we read."""
    reader = csv.DictReader(f)
    missing = [c for c in columns if c not in (reader.fieldnames or ())]
    if missing:
        raise ValueError(f"{path}: missing column(s) {', '.join(missing)}")
    return reader


def load_crm(path) -> list[PersonRecord]:
    """crm.csv: contact_id, full_name, email, phone, address, updated (ISO date)."""
    out = []
    with open(path, newline="", encoding="utf-8") as f:
        for row in _rows(f, path, CRM_COLUMNS):
            out.append(PersonRecord(
                record_id=f"crm:{row['contact_id']}",
                source="crm",
                name=row["full_name"],
                email=row["email"],
                phone=_crm_phone(row["phone"]),
                address=row["address"],
                updated=date.fromisoformat(row["updated"]),
            ))
    return out


def _crm_phone(cell: str) -> str:
    """The CRM writes phone cells as ="07700 900123" so spreadsheets keep the leading zero. Unwrap that guard.

    Keep the rest as written: the leading 0 or + is what tells normalise_phone which country the number is in.
    """
    if cell.startswith('="') and cell.endswith('"'):
        return cell[2:-1]
    return cell


def load_billing(path) -> list[PersonRecord]:
    """billing.csv: account_no, first_name, last_name, email, phone, address_line, town, last_changed.

    Billing keeps first and last names in two columns and dates as DD/MM/YYYY.
    """
    out = []
    with open(path, newline="", encoding="utf-8") as f:
        for row in _rows(f, path, BILLING_COLUMNS):
            name = " ".join(part for part in (row["first_name"], row["last_name"]) if part)
            address = ", ".join(part for part in (row["address_line"], row["town"]) if part)
            out.append(PersonRecord(
                record_id=f"billing:{row['account_no']}",
                source="billing",
                name=name,
                email=row["email"],
                phone=row["phone"],
                address=address,
                updated=datetime.strptime(row["last_changed"], "%d/%m/%Y").date(),
            ))
    return out


def load_support(path) -> list[PersonRecord]:
    """support.jsonl: one JSON object per line with requester_id, name, email, phone (optional), updated_at (UTC).

    The web form has no address field, so support records have address "".
    """
    out = []
    with open(path, encoding="utf-8") as f:
        for line_no, line in enumerate(f, start=1):
            if not line.strip():
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(f"{path}: line {line_no}: {exc.msg}") from None
            missing = [key for key in SUPPORT_KEYS if key not in obj]
            if missing:
                raise ValueError(f"{path}: line {line_no}: missing {', '.join(missing)}")
            out.append(PersonRecord(
                record_id=f"support:{obj['requester_id']}",
                source="support",
                name=obj.get("name") or "",
                email=obj.get("email") or "",
                phone=obj.get("phone") or "",
                address="",
                updated=datetime.fromisoformat(obj["updated_at"].replace("Z", "+00:00")).date(),
            ))
    return out


def load_sources(folder) -> list[PersonRecord]:
    """All three exports in a folder: the CRM first, then billing, then support."""
    folder = Path(folder)
    return load_crm(folder / "crm.csv") + load_billing(folder / "billing.csv") + load_support(folder / "support.jsonl")


def load_truth(path) -> dict[str, str]:
    """truth.csv: record_id, person. Records with the same person label belong to the same human."""
    with open(path, newline="", encoding="utf-8") as f:
        return {row["record_id"]: row["person"] for row in _rows(f, path, ("record_id", "person"))}
