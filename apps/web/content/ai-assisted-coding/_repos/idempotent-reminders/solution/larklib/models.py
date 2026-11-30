"""Records. Every record is immutable: change one with dataclasses.replace and put it back in the store."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime


@dataclass(frozen=True)
class Patron:
    id: str
    name: str
    email: str | None  # None: no email on file
    tz: str  # the patron's zone as a fixed UTC offset, such as "+05:30"
    reminders: bool = False  # the courtesy-reminder switch on the account page (LARK-318)
    blocked: bool = False  # card blocked for unpaid charges: no borrowing until it is cleared


@dataclass(frozen=True)
class Title:
    id: str
    name: str
    author: str


@dataclass(frozen=True)
class Copy:
    id: str
    title_id: str
    branch: str


@dataclass(frozen=True)
class Loan:
    id: str
    copy_id: str
    patron_id: str
    out_at: datetime  # aware, UTC
    due: datetime  # NAIVE: the wall-clock time printed on the receipt, on the patron's own clock
    returned_at: datetime | None = None
    renewals: int = 0

    @property
    def is_open(self) -> bool:
        return self.returned_at is None


@dataclass(frozen=True)
class Hold:
    id: str
    title_id: str
    patron_id: str
    placed_at: datetime
    seq: int  # breaks ties between holds placed in the same second
    status: str = "waiting"  # waiting | offered | fulfilled | expired | cancelled
    paused_until: datetime | None = None  # a patron going away pauses a hold and keeps their place
    copy_id: str | None = None  # the copy set aside for this hold, once it is offered
    offered_at: datetime | None = None
    expires_at: datetime | None = None


@dataclass(frozen=True)
class Notification:
    """One line of the notification log: one notice, from the moment we decide to send it."""

    key: str  # the business event the notice is about: one key, one notice, ever
    kind: str  # due_soon | due_now | overdue | hold_ready
    patron_id: str
    ref: str  # the loan or hold the email is about
    status: str  # sending (no answer yet) | sent | delivered | bounced | undeliverable
    message_id: str | None
    at: datetime


@dataclass(frozen=True)
class OutboxRow:
    """Work decided inside a desk transaction, waiting to be handed to the job queue (a transactional outbox)."""

    id: str
    kind: str
    payload: dict
    run_at: datetime
