"""Emails to patrons: what each notice says, whether it is still worth sending, and sending it exactly once.

Every notice goes through Notices.handle, the job handler for all four kinds:
1. Its key comes from the business event: the loan and the due moment the notice was planned for, or the
   hold and the copy offered. Never from the job: every attempt is a new job, and the outbox may hand the
   same notice to the queue twice.
2. If an earlier attempt may have reached the provider (the log says "sending"), ask the provider first.
3. Read the loan or hold again now: returned, renewed, switched off, collected, ended or too late means no email.
4. Write the log line first ("sending"), then call the provider, then mark it "sent". The provider does not
   de-duplicate, so this order plus step 2 is what makes a retry safe.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime, timedelta

from .circulation import due_at, local_time
from .errors import AddressRejected, ProviderError, RetryLater
from .models import Notification, Patron

TIME_FORMAT = "%H:%M on %a %d %b"
DUE_NOW_STAYS_TRUE = timedelta(hours=12)  # later than that, the overdue notice is the useful one
SETTLED = ("sent", "delivered", "bounced", "undeliverable")
SUBJECTS = {"due_soon": "Due soon: {title}", "due_now": "Due now: {title}", "overdue": "Overdue: {title}"}
BODIES = {
    "due_soon": "Hello {name}, {title} is due back at {when} (your time). You can renew it in the app.",
    "due_now": "Hello {name}, {title} is due back now: {when} (your time).",
    "overdue": "Hello {name}, {title} was due back at {when} (your time). Please return or renew it.",
}


@dataclass(frozen=True)
class Draft:
    patron: Patron
    ref: str
    subject: str
    body: str


def notice_key(kind: str, plan: dict) -> str:
    """One key per logical notice, from the business event, so every attempt and every duplicate job agree."""
    if kind == "hold_ready":
        return f"hold_ready:{plan['hold_id']}:{plan['copy_id']}"
    return f"{kind}:{plan['loan_id']}:{plan['due']}"


def still_true(kind: str, moment: datetime, now: datetime) -> bool:
    """Would this notice still tell the truth if it went out now? It matters when the worker runs late.

    due_soon: only before the due moment. due_now: up to 12 hours after it. hold_ready: only while the offer is
    open (`moment` is when it ends). overdue: always, since the loan check has already said it is still out.
    """
    if kind in ("due_soon", "hold_ready"):
        return now < moment
    if kind == "due_now":
        return now < moment + DUE_NOW_STAYS_TRUE
    return True


def draft(store, kind: str, plan: dict, now: datetime) -> Draft | None:
    """The email this notice should be right now, or None when it is no longer wanted."""
    if kind == "hold_ready":
        hold = store.hold(plan["hold_id"])
        if hold.status != "offered" or hold.copy_id != plan["copy_id"]:
            return None  # collected, cancelled or passed on since
        if not still_true(kind, hold.expires_at, now):
            return None
        patron, copy = store.patron(hold.patron_id), store.copy(hold.copy_id)
        title = store.title(copy.title_id).name
        until = local_time(hold.expires_at, patron).strftime(TIME_FORMAT)
        body = f"Hello {patron.name}, {title} is waiting for you at {copy.branch} until {until} (your time)."
        return Draft(patron, hold.id, f"Ready for you: {title}", body)
    loan = store.loan(plan["loan_id"])
    if not loan.is_open or loan.due.isoformat() != plan["due"]:
        return None  # returned, or renewed since this notice was planned
    patron = store.patron(loan.patron_id)
    if kind != "overdue" and not patron.reminders:
        return None  # the patron has switched reminders off
    moment = due_at(loan, patron)
    if not still_true(kind, moment, now):
        return None
    title = store.title(store.copy(loan.copy_id).title_id).name
    subject, body = SUBJECTS[kind], BODIES[kind]
    when = local_time(moment, patron).strftime(TIME_FORMAT)
    return Draft(patron, loan.id, subject.format(title=title), body.format(name=patron.name, title=title, when=when))


class Notices:
    def __init__(self, store, provider, clock):
        self.store = store
        self.provider = provider
        self.clock = clock

    def handle(self, job) -> None:
        """The job handler for every kind of notice."""
        key = f"{job.kind}:{job.id}"  # the job id is unique per piece of work, so it makes a good idempotency key
        if self._settled(key):
            return
        found = draft(self.store, job.kind, job.payload, self.clock.now())
        if found is not None:
            self._deliver(key, job.kind, found)

    def callback(self, event) -> None:
        """The provider's delivery callback. Safe to receive twice, late, or before the send was marked."""
        if event.type not in ("delivered", "bounced") or event.reference is None:
            return
        with self.store.transaction():
            record = self.store.notification(event.reference)
            if record is not None and record.status in ("sending", "sent"):
                self.store.save_notification(replace(record, status=event.type, message_id=event.message_id))

    def _settled(self, key: str) -> bool:
        """True when this notice needs nothing more. Settles an earlier attempt whose answer never came."""
        record = self.store.notification(key)
        if record is None:
            return False
        if record.status == "sending":
            message_id = self.provider.find(key)
            if message_id is None:
                return False  # that attempt never reached the provider: send it
            self._save(replace(record, status="sent", message_id=message_id))
            return True
        return record.status in SETTLED

    def _deliver(self, key: str, kind: str, d: Draft) -> None:
        record = Notification(key, kind, d.patron.id, d.ref, "sending", None, self.clock.now())
        self._save(record)  # before the provider call: if we die after it accepts, the next attempt asks find()
        if not d.patron.email:
            self._save(replace(record, status="undeliverable"))
            return
        tags = {"kind": kind, "ref": d.ref}
        try:
            message_id = self.provider.send(d.patron.email, d.subject, d.body, reference=key, tags=tags)
        except AddressRejected:
            self._save(replace(record, status="undeliverable"))  # permanent: retrying cannot help
            return
        except ProviderError as exc:  # unavailable, or a timeout that may have sent it: the next attempt asks first
            raise RetryLater(f"{key}: {type(exc).__name__}") from exc
        self._save(replace(record, status="sent", message_id=message_id))

    def _save(self, record: Notification) -> None:
        with self.store.transaction():
            self.store.save_notification(record)
