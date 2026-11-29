"""The event type and the checks every event must pass before Relay accepts it."""
from __future__ import annotations

import json
from dataclasses import dataclass, field

MAX_KEY_LEN = 128
MAX_PAYLOAD_BYTES = 4096  # the store's limit, compact JSON


@dataclass(frozen=True)
class Event:
    """One event. `key` groups events whose order matters (for example one account)."""

    id: str
    key: str
    seq: int
    payload: dict = field(default_factory=dict)


def payload_size(payload: dict) -> int:
    """Size in bytes of the payload as the store measures it: compact JSON, UTF-8."""
    return len(json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8"))


def validate(event: Event) -> str | None:
    """Return the reason the event is invalid, or None when it is fine."""
    if not isinstance(event.id, str) or not event.id:
        return "missing_id"
    if not isinstance(event.key, str) or not event.key:
        return "missing_key"
    if len(event.key) > MAX_KEY_LEN:
        return "key_too_long"
    if not isinstance(event.seq, int) or event.seq < 0:
        return "bad_seq"
    if not isinstance(event.payload, dict):
        return "bad_payload"
    if payload_size(event.payload) > MAX_PAYLOAD_BYTES:
        return "payload_too_large"
    return None


def parse(raw: str) -> Event:
    """Parse one request body. Raises ValueError on anything that is not an event object."""
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise ValueError(f"not JSON: {exc.msg}") from None
    if not isinstance(data, dict):
        raise ValueError("body must be a JSON object")
    try:
        return Event(
            id=data["id"],
            key=data["key"],
            seq=data.get("seq", 0),
            payload=data.get("payload", {}),
        )
    except KeyError as exc:
        raise ValueError(f"missing field {exc.args[0]}") from None
