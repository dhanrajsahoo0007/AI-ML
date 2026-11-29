"""Replay dead letters after an incident. Operators run this by hand; see the runbook.

    report = replay(sink, processor, reasons={"store_unavailable"})

Only reasons that can succeed on a second try are replayed by default. A refused event
(`store_rejected`) needs a human decision first, so it is never replayed automatically.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from relay.deadletter import DeadLetter, DeadLetterSink

RETRYABLE_REASONS = frozenset({"store_unavailable", "store_error"})


@dataclass
class ReplayReport:
    replayed: list[str] = field(default_factory=list)
    refused: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)

    def summary(self) -> str:
        return (
            f"replayed {len(self.replayed)}, refused {len(self.refused)}, "
            f"skipped {len(self.skipped)}"
        )


def _ordered(entries: list[DeadLetter]) -> list[DeadLetter]:
    """Per key, oldest seq first, so a replay keeps per-key order. Keys keep first-seen order."""
    first_seen: dict[str, int] = {}
    for i, d in enumerate(entries):
        first_seen.setdefault(d.event.key, i)
    return sorted(entries, key=lambda d: (first_seen[d.event.key], d.event.seq))


def replay(
    sink: DeadLetterSink,
    processor,
    reasons: set[str] | frozenset[str] = RETRYABLE_REASONS,
    limit: int | None = None,
) -> ReplayReport:
    """Re-submit dead letters with one of `reasons` through `processor`.

    Entries that are replayed or refused leave the sink; skipped ones stay. If the
    processor dead-letters an event again, it comes back as a new entry.
    """
    unknown = set(reasons) - RETRYABLE_REASONS
    if unknown:
        raise ValueError(f"not safe to replay automatically: {', '.join(sorted(unknown))}")
    report = ReplayReport()
    keep: list[DeadLetter] = []
    chosen: list[DeadLetter] = []
    for d in sink.entries:
        if d.reason in reasons and (limit is None or len(chosen) < limit):
            chosen.append(d)
        else:
            keep.append(d)
            report.skipped.append(d.event.id)
    sink.entries = keep
    for d in _ordered(chosen):
        if processor.submit(d.event):
            report.replayed.append(d.event.id)
        else:
            report.refused.append(d.event.id)
    return report
