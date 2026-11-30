"""Read the courier app's event feed and replay it into a tracker.

The feed is JSON lines, one event per line, in the order the app sent them. Blank lines and lines that start
with # are skipped. Kinds:

    {"kind": "courier",  "courier": "amara", "rate": "18.45"}
    {"kind": "delivery", "id": "LK-1001", "courier": "amara", "start": "<time>", "end": "<time>"}
    {"kind": "rate",     "courier": "amara", "rate": "19.10", "effective": "<time>"}
    {"kind": "payout",   "up_to": "<time>"}

Times are ISO 8601 with a UTC offset (see clock.py). Every error names the 1-based line of the file.
"""
from __future__ import annotations

import json
from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from pathlib import Path
from typing import Iterable, Union

from .clock import duration_seconds, parse_time
from .money import parse_money


class DataError(ValueError):
    def __init__(self, message: str, line: int):
        super().__init__(f"line {line}: {message}")
        self.line = line


@dataclass(frozen=True)
class CourierAdded:
    line: int
    courier_id: str
    rate: Decimal


@dataclass(frozen=True)
class DeliveryDone:
    line: int
    delivery_id: str
    courier_id: str
    start: datetime
    end: datetime


@dataclass(frozen=True)
class RateChanged:
    line: int
    courier_id: str
    rate: Decimal
    effective: datetime


@dataclass(frozen=True)
class PayoutRun:
    line: int
    up_to: datetime
    up_to_text: str


Event = Union[CourierAdded, DeliveryDone, RateChanged, PayoutRun]

REQUIRED = {
    "courier": ("courier", "rate"),
    "delivery": ("id", "courier", "start", "end"),
    "rate": ("courier", "rate", "effective"),
    "payout": ("up_to",),
}
# Any event may carry a free-text "note". Anything else is refused, so a typo such as "strat" is caught here.
ALLOWED = {kind: {"kind", "note", *fields} for kind, fields in REQUIRED.items()}


def read_events(lines: Iterable[str]) -> list[Event]:
    events: list[Event] = []
    for number, raw in enumerate(lines, start=1):
        text = raw.strip()
        if not text or text.startswith("#"):
            continue
        try:
            row = json.loads(text)
        except json.JSONDecodeError as exc:
            raise DataError(f"not JSON: {exc.msg}", number) from None
        if not isinstance(row, dict):
            raise DataError("each line must be a JSON object", number)
        kind = row.get("kind")
        if kind not in REQUIRED:
            raise DataError(f"unknown kind {kind!r}", number)
        missing = [f for f in REQUIRED[kind] if not isinstance(row.get(f), str) or not row[f].strip()]
        if missing:
            raise DataError(f"{kind} event needs text for: {', '.join(missing)}", number)
        unknown = sorted(set(row) - ALLOWED[kind])
        if unknown:
            raise DataError(f"{kind} event has unknown fields: {', '.join(unknown)}", number)
        try:
            events.append(_build(kind, row, number))
        except DataError:
            raise
        except ValueError as exc:
            raise DataError(str(exc), number) from None
    return events


def _build(kind: str, row: dict, number: int) -> Event:
    if kind == "courier":
        return CourierAdded(number, row["courier"].strip(), parse_money(row["rate"]))
    if kind == "rate":
        return RateChanged(number, row["courier"].strip(), parse_money(row["rate"]), parse_time(row["effective"]))
    if kind == "payout":
        return PayoutRun(number, parse_time(row["up_to"]), row["up_to"].strip())
    start, end = parse_time(row["start"]), parse_time(row["end"])
    if duration_seconds(start, end) < 0:
        raise DataError(f"delivery {row['id']} ends before it starts", number)
    return DeliveryDone(number, row["id"].strip(), row["courier"].strip(), start, end)


def load_events(path: str | Path) -> list[Event]:
    with open(path, encoding="utf-8") as fh:
        return read_events(fh.read().splitlines())


def summarise(events: list[Event]) -> str:
    """One line for a person: what the feed holds and the span of time it covers."""
    counts = Counter(type(e).__name__ for e in events)
    times = [t for e in events for t in _times(e)]
    span = f"{min(times).isoformat()} to {max(times).isoformat()}" if times else "no times"
    return (f"{counts['CourierAdded']} couriers, {counts['DeliveryDone']} deliveries, "
            f"{counts['RateChanged']} rate changes, {counts['PayoutRun']} payout runs; {span}")


def _times(event: Event) -> tuple[datetime, ...]:
    if isinstance(event, DeliveryDone):
        return (event.start, event.end)
    if isinstance(event, RateChanged):
        return (event.effective,)
    if isinstance(event, PayoutRun):
        return (event.up_to,)
    return ()


def replay(events: Iterable[Event], tracker) -> list[tuple[PayoutRun, Decimal]]:
    """Apply events in feed order. Returns each payout run with the amount it paid.

    A tracker error (an unknown courier, a bad rate) becomes a DataError naming the event's line.
    """
    runs = []
    for event in events:
        try:
            if isinstance(event, CourierAdded):
                tracker.add_courier(event.courier_id, event.rate)
            elif isinstance(event, DeliveryDone):
                tracker.record_delivery(event.delivery_id, event.courier_id, event.start, event.end)
            elif isinstance(event, RateChanged):
                tracker.set_rate(event.courier_id, event.rate, event.effective)
            else:
                runs.append((event, tracker.pay_up_to(event.up_to)))
        except (KeyError, ValueError) as exc:
            raise DataError(f"{type(exc).__name__}: {exc}", event.line) from exc
    return runs
