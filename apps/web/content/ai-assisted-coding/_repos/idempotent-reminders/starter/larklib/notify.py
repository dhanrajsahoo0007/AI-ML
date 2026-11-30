"""Emails to patrons. Only the overdue notice is live; LARK-318 and LARK-325 add more kinds."""
from __future__ import annotations

from .circulation import OVERDUE_AFTER, due_at, local_time
from .errors import ProviderTimeout
from .models import Notification

TIME_FORMAT = "%H:%M on %a %d %b"


def send_email(provider, patron, subject: str, body: str, *, kind: str, ref: str) -> str | None:
    """Email one patron about one loan or hold. Returns the provider's message id, or None when the patron
    has no email on file. The tags let reports and support find every email about a record."""
    if not patron.email:
        return None
    tags = {"kind": kind, "ref": ref}
    try:
        return provider.send(patron.email, subject, body, tags=tags)
    except ProviderTimeout:
        # The provider answers within a second when it has sent something, so a timeout means the email never
        # went out. Send it again now rather than wait a minute for the job to come round.
        return provider.send(patron.email, subject, body, tags=tags)


def overdue_notice(app, job) -> None:
    """Job handler: tell a patron their loan is a day overdue."""
    store = app.store
    loan = store.loan(job.payload["loan_id"])
    patron = store.patron(loan.patron_id)
    now = app.clock.now()
    due = due_at(loan, patron)
    if not loan.is_open or now < due + OVERDUE_AFTER:
        return  # returned, or renewed since this job was queued
    title = store.title(store.copy(loan.copy_id).title_id)
    when = local_time(due, patron).strftime(TIME_FORMAT)
    body = f"Hello {patron.name}, {title.name} was due back at {when} (your time). Please return or renew it."
    message_id = send_email(app.provider, patron, f"Overdue: {title.name}", body, kind="overdue", ref=loan.id)
    status = "sent" if message_id else "undeliverable"
    store.add_notification(Notification("overdue", patron.id, loan.id, status, message_id, now))
