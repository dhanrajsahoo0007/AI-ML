"""The shapes shared across the service: a ticket from the export, and the result written for it."""
from __future__ import annotations

from dataclasses import dataclass

# Support-ops owns this list. `other` is a real answer, not a fallback: the team reviews the share of `other`
# every Monday to decide whether the list needs a new category.
CATEGORIES = (
    "billing",
    "outage",
    "slow_speed",
    "equipment",
    "moving_home",
    "cancellation",
    "account_access",
    "other",
)

# The help-desk export's columns, in order.
COLUMNS = ("ticket_id", "received_at", "channel", "message")


@dataclass(frozen=True)
class Ticket:
    ticket_id: str
    received_at: str
    channel: str
    message: str


@dataclass(frozen=True)
class Result:
    """What the service decided for one ticket.

    status is "ok", "failed" or "rejected". category is set only when status is "ok"; reason says why a ticket
    is not "ok".
    """

    ticket: Ticket
    status: str
    category: str | None
    reason: str | None = None

    def to_json(self) -> dict:
        return {
            "ticket_id": self.ticket.ticket_id,
            "received_at": self.ticket.received_at,
            "channel": self.ticket.channel,
            "message": self.ticket.message,
            "category": self.category,
            "status": self.status,
            "reason": self.reason,
        }
