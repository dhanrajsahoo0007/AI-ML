"""The circulation desk: checkouts, renewals, returns and holds. Every rule a librarian applies lives here.

A desk action writes the notices it makes necessary to the outbox, inside its own transaction, so the action
and its notices cannot disagree after a crash. Whether each notice is still worth sending is decided by the
worker when it is due (notify.py), so a renewal or a return has nothing to cancel.
"""
from __future__ import annotations

from dataclasses import replace
from datetime import datetime, time, timedelta

from . import holds
from .clock import UTC, zone
from .errors import CirculationError
from .models import Hold, Loan, Patron

LOAN_DAYS = 14
DUE_TIME = time(20, 0)  # receipts say "due by 20:00", on the patron's own clock
MAX_RENEWALS = 2
OVERDUE_AFTER = timedelta(hours=24)  # the overdue notice goes out a day after the due moment
# The notices one due moment may need, and when each is due, counted from that moment.
LOAN_NOTICES = (("due_soon", -timedelta(hours=24)), ("due_now", timedelta(0)), ("overdue", OVERDUE_AFTER))


def due_at(loan: Loan, patron: Patron) -> datetime:
    """The moment `loan` falls due, as an aware UTC datetime. `loan.due` is the receipt's wall-clock time, on
    the patron's own clock."""
    return loan.due.replace(tzinfo=zone(patron.tz)).astimezone(UTC)


def local_time(moment: datetime, patron: Patron) -> datetime:
    """A moment as the patron's own clock shows it."""
    return moment.astimezone(zone(patron.tz))


class Library:
    def __init__(self, store, clock):
        self.store = store
        self.clock = clock

    def checkout(self, patron_id: str, copy_id: str) -> Loan:
        now = self.clock.now()
        with self.store.transaction():
            patron = self.store.patron(patron_id)
            copy = self.store.copy(copy_id)
            if patron.blocked:
                raise CirculationError(f"{patron.id}: card blocked")
            if self.store.open_loan(copy.id) is not None:
                raise CirculationError(f"{copy.id} is already on loan")
            offer = holds.offer_holding(self.store, copy.id)
            if offer is not None:
                if offer.patron_id != patron.id:
                    raise CirculationError(f"{copy.id} is set aside for a hold")
                if now >= offer.expires_at:
                    raise CirculationError(f"{offer.id}: the offer ran out at {offer.expires_at:%Y-%m-%d %H:%M} UTC")
                self.store.put(replace(offer, status="fulfilled"))
            local_today = local_time(now, patron).date()
            due = datetime.combine(local_today + timedelta(days=LOAN_DAYS), DUE_TIME)
            loan = self.store.put(Loan(self.store.next_id("l", "loans"), copy.id, patron.id, now, due))
            self._plan_notices(loan, patron)
        return loan

    def renew(self, loan_id: str) -> Loan:
        with self.store.transaction():
            loan = self.store.loan(loan_id)
            if not loan.is_open:
                raise CirculationError(f"{loan.id} has been returned")
            if loan.renewals >= MAX_RENEWALS:
                raise CirculationError(f"{loan.id} has been renewed {MAX_RENEWALS} times already")
            title_id = self.store.copy(loan.copy_id).title_id
            if any(h.status == "waiting" for h in self.store.holds_for(title_id)):
                raise CirculationError(f"{loan.id}: someone is waiting for this title")
            loan = self.store.put(replace(loan, due=loan.due + timedelta(days=LOAN_DAYS), renewals=loan.renewals + 1))
            self._plan_notices(loan, self.store.patron(loan.patron_id))
        return loan

    def return_copy(self, copy_id: str) -> Loan:
        now = self.clock.now()
        with self.store.transaction():
            loan = self.store.open_loan(copy_id)
            if loan is None:
                raise CirculationError(f"{copy_id} is not on loan")
            loan = self.store.put(replace(loan, returned_at=now))
            # In the same transaction as the return: two counters cannot hand one place in the queue two copies.
            holds.offer_copy(self.store, self.store.copy(copy_id), now)
        return loan

    def place_hold(self, patron_id: str, title_id: str) -> Hold:
        now = self.clock.now()
        with self.store.transaction():
            patron = self.store.patron(patron_id)
            title = self.store.title(title_id)
            if any(self._on_shelf(c.id) for c in self.store.copies_of(title.id)):
                raise CirculationError(f"{title.id}: a copy is on the shelf, borrow that instead")
            queue = self.store.holds_for(title.id)
            if any(h.patron_id == patron.id and h.status in ("waiting", "offered") for h in queue):
                raise CirculationError(f"{patron.id} already has a hold on {title.id}")
            seq = max((h.seq for h in self.store.holds.values()), default=0) + 1
            return self.store.put(Hold(self.store.next_id("h", "holds"), title.id, patron.id, now, seq))

    def pause_hold(self, hold_id: str, until: datetime | None) -> Hold:
        """Pause a waiting hold until `until` (None ends the pause). The hold keeps its place in the queue."""
        with self.store.transaction():
            hold = self.store.hold(hold_id)
            if hold.status != "waiting":
                raise CirculationError(f"{hold.id} is {hold.status}, not waiting")
            return self.store.put(replace(hold, paused_until=until.astimezone(UTC) if until else None))

    def cancel_hold(self, hold_id: str) -> Hold:
        now = self.clock.now()
        with self.store.transaction():
            hold = self.store.hold(hold_id)
            if hold.status not in ("waiting", "offered"):
                raise CirculationError(f"{hold.id} is {hold.status}")
            cancelled = self.store.put(replace(hold, status="cancelled"))
            if hold.status == "offered":  # the copy set aside goes to the next eligible holder now
                holds.offer_copy(self.store, self.store.copy(hold.copy_id), now)
        return cancelled

    def set_reminders(self, patron_id: str, on: bool) -> Patron:
        """The switch on the account page. Read again when each reminder is due, so it also stops queued ones."""
        with self.store.transaction():
            return self.store.put(replace(self.store.patron(patron_id), reminders=bool(on)))

    def waiting_list(self, title_id: str) -> list[tuple[Hold, bool]]:
        """The librarians' screen: waiting holds in queue order, each with whether it could be offered a copy now."""
        now = self.clock.now()
        waiting = [h for h in self.store.holds_for(title_id) if h.status == "waiting"]
        return [(h, holds.eligible(h, self.store.patron(h.patron_id), now)) for h in waiting]

    def _on_shelf(self, copy_id: str) -> bool:
        return self.store.open_loan(copy_id) is None and holds.offer_holding(self.store, copy_id) is None

    def _plan_notices(self, loan: Loan, patron: Patron) -> None:
        """Inside the caller's transaction: every notice this due moment may need, in the outbox."""
        moment = due_at(loan, patron)
        plan = {"loan_id": loan.id, "due": loan.due.isoformat()}
        for kind, offset in LOAN_NOTICES:
            self.store.add_outbox(kind, plan, moment + offset)
