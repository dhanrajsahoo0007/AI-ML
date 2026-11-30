"""Part 1: one normaliser per field.

Each function takes the text a source holds and returns a canonical string, or None when there is nothing usable
in it. Scoring compares canonical strings, so two ways of writing the same value must give the same string, and
two different values must not. Keep the four functions separate: each one has its own tests.
"""
from __future__ import annotations

# Address words as people abbreviate them.
ABBREVIATIONS = {
    "rd": "road", "st": "street", "ln": "lane", "cl": "close", "ave": "avenue", "av": "avenue",
    "cres": "crescent", "dr": "drive", "ct": "court", "pl": "place", "sq": "square", "gdns": "gardens",
    "tce": "terrace", "terr": "terrace", "apt": "flat",
}

# Words that are not part of anyone's name.
TITLES = {"mr", "mrs", "ms", "miss", "mx", "dr", "prof", "sir"}

DEFAULT_COUNTRY_CODE = "44"   # most customers are in the UK


def normalise_email(text: str) -> str | None:
    """Email addresses are not case-sensitive in practice: compare them in lowercase."""
    return text.lower() or None


def normalise_phone(text: str) -> str | None:
    """E.164: a "+" and the digits, for example +447700900123."""
    raise NotImplementedError("Part 1")


def normalise_name(text: str) -> str | None:
    raise NotImplementedError("Part 1")


def normalise_address(text: str) -> str | None:
    raise NotImplementedError("Part 1")
