"""Where accepted events go when they cannot be written. Every entry carries a reason."""
from __future__ import annotations

from dataclasses import dataclass

from relay.events import Event


@dataclass(frozen=True)
class DeadLetter:
    event: Event
    reason: str


class DeadLetterSink:
    """In-memory sink. Production replays these by hand, so the reason must say why."""

    def __init__(self) -> None:
        self.entries: list[DeadLetter] = []

    def record(self, event: Event, reason: str) -> None:
        if not reason:
            raise ValueError("a dead letter needs a reason")
        self.entries.append(DeadLetter(event, reason))

    def ids(self, reason: str | None = None) -> list[str]:
        return [d.event.id for d in self.entries if reason is None or d.reason == reason]
