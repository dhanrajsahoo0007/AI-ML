"""Where accepted events go when they cannot be written. Every entry carries a reason."""
from __future__ import annotations

from dataclasses import dataclass

from relay.events import Event


@dataclass(frozen=True)
class DeadLetter:
    event: Event
    reason: str


class DeadLetterSink:
    """In-memory dead-letter sink.

    Entries are kept in arrival order. Operators replay them by hand after an incident.
    """

    def __init__(self) -> None:
        self.entries: list[DeadLetter] = []

    def record(self, event: Event, reason: str = "unknown") -> None:
        """Record an event that could not be written, with the reason why."""
        self.entries.append(DeadLetter(event, reason or "unknown"))

    def ids(self, reason: str | None = None) -> list[str]:
        return [d.event.id for d in self.entries if reason is None or d.reason == reason]
