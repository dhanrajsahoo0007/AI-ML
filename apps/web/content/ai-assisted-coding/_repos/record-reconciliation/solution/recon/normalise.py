"""Part 1: one normaliser per field.

Each function takes the text a source holds and returns a canonical string, or None when there is nothing usable
in it. Scoring compares canonical strings, so two ways of writing the same value must give the same string, and
two different values must not. Keep the four functions separate: each one has its own tests.
"""
from __future__ import annotations

import re
import unicodedata

# Address words as people abbreviate them.
ABBREVIATIONS = {
    "rd": "road", "st": "street", "ln": "lane", "cl": "close", "ave": "avenue", "av": "avenue",
    "cres": "crescent", "dr": "drive", "ct": "court", "pl": "place", "sq": "square", "gdns": "gardens",
    "tce": "terrace", "terr": "terrace", "apt": "flat",
}

# Words that are not part of anyone's name.
TITLES = {"mr", "mrs", "ms", "miss", "mx", "dr", "prof", "sir"}

DEFAULT_COUNTRY_CODE = "44"   # most customers are in the UK


def _fold(text: str) -> str:
    """Lowercase, with accents removed: "Zoë" becomes "zoe"."""
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(c for c in decomposed if not unicodedata.combining(c)).lower()


def normalise_email(text: str) -> str | None:
    """Trimmed and lowercase. Dots and +tags stay: some providers deliver those to different mailboxes."""
    email = text.strip().lower()
    local, at, domain = email.partition("@")
    if not local or not at or not domain or "@" in domain or any(c.isspace() for c in email):
        return None
    return email


def normalise_phone(text: str) -> str | None:
    """E.164: a "+" and the digits, for example +447700900123.

    A leading 0 is a UK trunk prefix, 00 means +, and the "(0)" in "+44 (0)20 ..." is dropped. Digits with no
    0, 00 or + in front could be from any country, so they give None, as does anything under 9 digits.
    """
    text = text.strip().replace("(0)", "")
    digits = re.sub(r"\D", "", text)
    if text.startswith("+"):
        number = digits
    elif digits.startswith("00"):
        number = digits[2:]
    elif digits.startswith("0"):
        number = DEFAULT_COUNTRY_CODE + digits[1:]
    else:
        return None
    return f"+{number}" if 9 <= len(number) <= 15 else None


def normalise_name(text: str) -> str | None:
    """Name tokens, lowercase, accents and titles removed, in sorted order.

    Sorting makes "Hale, Robert", "HALE Robert" and "robert hale" one name without guessing which word is the
    surname. Hyphens split ("Ng-Baptiste" is "ng baptiste"), apostrophes go ("O'Neill" is "oneill"). An initial
    stays a token of its own: "R. Hale" must not become "Robert Hale", because it might be Ruth.
    """
    folded = _fold(text).replace("'", "").replace("\u2019", "")
    tokens = [t for t in re.split(r"[^a-z]+", folded) if t and t not in TITLES]
    return " ".join(sorted(tokens)) or None


def normalise_address(text: str) -> str | None:
    """Lowercase words with punctuation removed and abbreviations written out.

    "St" straight after the house number, or first, is Saint ("3 St Elwen Cl"); anywhere else it is Street
    ("12 Mill St").
    """
    tokens = re.findall(r"[a-z0-9]+", _fold(text).replace("'", ""))
    words = []
    for i, token in enumerate(tokens):
        if token == "st" and (i == 0 or tokens[i - 1].isdigit()):
            words.append("saint")
        else:
            words.append(ABBREVIATIONS.get(token, token))
    return " ".join(words) or None
