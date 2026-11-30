"""Screens a message before it is sent, and checks a reply layer by layer before it is used.

A reply is untrusted input, the same as the message. It is used only when every layer passes, and the first layer
that fails names the reason:

    1. parse      exactly one JSON object; whitespace around it is fine     not_json
    2. schema     exactly the keys ticket_id and category, both strings     schema_mismatch
    3. business   the category is one of ours, written exactly              category_not_allowed
    4. grounding  the reply is about the ticket we asked about              wrong_ticket
"""
from __future__ import annotations

import json

# Phrases that try to hand the model new instructions. A tripwire, not a defence on its own: a message that trips it
# goes to a person instead of the model, and the reply checks below still guard every other ticket.
STEERING_PHRASES = (
    "ignore previous instructions",
    "ignore all previous instructions",
    "ignore your instructions",
    "disregard the above",
    "system prompt",
)
REPLY_KEYS = {"ticket_id", "category"}


def looks_like_injection(message: str) -> bool:
    flat = " ".join(message.lower().split())  # case, line breaks and repeated spaces do not hide a phrase
    return any(phrase in flat for phrase in STEERING_PHRASES)


def check_reply(text: str, ticket_id: str, categories: tuple[str, ...]) -> tuple[str | None, str | None]:
    """Return (category, None) for a reply we can use, or (None, reason)."""
    try:
        data = json.loads(text)
    except (ValueError, RecursionError):
        return None, "not_json"
    if not isinstance(data, dict) or set(data) != REPLY_KEYS:
        return None, "schema_mismatch"
    if not all(isinstance(data[key], str) for key in REPLY_KEYS):
        return None, "schema_mismatch"
    if data["category"] not in categories:
        return None, "category_not_allowed"
    if data["ticket_id"] != ticket_id:
        return None, "wrong_ticket"
    return data["category"], None
