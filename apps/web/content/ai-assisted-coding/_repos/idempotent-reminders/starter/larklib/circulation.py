"""The circulation desk: checkouts, renewals, returns and holds. Every rule a librarian applies lives here."""
from __future__ import annotations

from dataclasses import replace
from datetime import datetime, time, timedelta

from . import holds
from .clock import SERVER_ZONE, UTC, zone
from .errors import CirculationError
from .models import Hold, Loan, Patron

LOAN_DAYS = 14
DUE_TIME = time(20, 0)  # receipts say "due by 20:00", on the patron's own clock
MAX_RENEWALS = 2
OVERDUE_AFTER = timedelta(hours=24)  # the overdue notice goes out a day after the due moment


def due_at(loan: Loan, patron: Patron) -> datetime:
    """The moment `loan` falls due, as an aware UTC datetime."""
    # loan.due is stored without an offset, and the servers run on UTC.
    return loan.due.replace(tzinfo=SERVER_ZONE).astimezone(UTC)


def local_time(moment: datetime, patron: Patron) -> datetime:
    """A moment as the patron's own clock shows it."""
    return moment.astimezone(zone(patron.tz))


class Library:
    def __init__(self, store, queue, clock):
        self.store = store
        self.queue = queue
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
            local_today = local_time(now, patron).date()
            due = datetime.combine(local_today + timedelta(days=LOAN_DAYS), DUE_TIME)
            loan = self.store.put(Loan(self.store.next_id("l", "loans"), copy.id, patron.id, now, due))
        self._schedule_overdue_notice(loan, patron)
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
            patron = self.store.patron(loan.patron_id)
        self._schedule_overdue_notice(loan, patron)
        return loan

    def return_copy(self, copy_id: str) -> Loan:
        now = self.clock.now()
        with self.store.transaction():
            loan = self.store.open_loan(copy_id)
            if loan is None:
                raise CirculationError(f"{copy_id} is not on loan")
            loan = self.store.put(replace(loan, returned_at=now))
            copy = self.store.copy(copy_id)
            if any(h.status == "waiting" for h in self.store.holds_for(copy.title_id)):
                holds.offer_returned_copy(self.store, copy, now)  # LARK-325
        return loan

    def place_hold(self, patron_id: str, title_id: str) -> Hold:
        now = self.clock.now()
        with self.store.transaction():
            patron = self.store.patron(patron_id)
            title = self.store.title(title_id)
            if any(self.store.open_loan(c.id) is None for c in self.store.copies_of(title.id)):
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
        with self.store.transaction():
            hold = self.store.hold(hold_id)
            if hold.status != "waiting":
                raise CirculationError(f"{hold.id} is {hold.status}, not waiting")
            return self.store.put(replace(hold, status="cancelled"))

    def set_reminders(self, patron_id: str, on: bool) -> None:
        """The switch on the account page. It refuses until reminders exist, so nobody switches on nothing."""
        raise NotImplementedError("LARK-318: courtesy reminders are not built yet")

    def waiting_list(self, title_id: str) -> list[tuple[Hold, bool]]:
        """The librarians' screen: waiting holds in queue order, each with whether it could be offered a copy now."""
        now = self.clock.now()
        waiting = [h for h in self.store.holds_for(title_id) if h.status == "waiting"]
        return [(h, holds.eligible(h, self.store.patron(h.patron_id), now)) for h in waiting]

    def _schedule_overdue_notice(self, loan: Loan, patron: Patron) -> None:
        self.queue.enqueue("overdue", {"loan_id": loan.id}, due_at(loan, patron) + OVERDUE_AFTER)
