"""Wiring. One App is one running process: the desk API, the worker and the provider's webhook.

The store, the queue and the provider stand for outside systems (the database, Redis, the email provider).
They outlive the process: to restart it, pass the same ones to create_app.
"""
from __future__ import annotations

from . import holds
from .circulation import Library
from .jobs import JobQueue, Worker
from .notify import Notices
from .store import Store

NOTICE_KINDS = ("due_soon", "due_now", "overdue", "hold_ready")


class App:
    def __init__(self, clock, provider, store: Store, queue: JobQueue):
        self.clock = clock
        self.provider = provider
        self.store = store
        self.queue = queue
        self.library = Library(store, clock)
        self.notices = Notices(store, provider, clock)
        handlers = {kind: self.notices.handle for kind in NOTICE_KINDS}
        handlers["offer_end"] = lambda job: holds.end_offer(store, job.payload, clock.now())
        self.worker = Worker(queue, handlers)

    # The desk
    def checkout(self, patron_id, copy_id):
        return self.library.checkout(patron_id, copy_id)

    def renew(self, loan_id):
        return self.library.renew(loan_id)

    def return_copy(self, copy_id):
        return self.library.return_copy(copy_id)

    def place_hold(self, patron_id, title_id):
        return self.library.place_hold(patron_id, title_id)

    def pause_hold(self, hold_id, until):
        return self.library.pause_hold(hold_id, until)

    def cancel_hold(self, hold_id):
        return self.library.cancel_hold(hold_id)

    def set_reminders(self, patron_id, on):
        return self.library.set_reminders(patron_id, on)

    # The worker
    def start(self) -> None:
        """Call once when the process starts, a restart after a crash included. A new worker holds no leases,
        so any job still leased belonged to a worker that died: hand it back to the queue now."""
        self.queue.release_leases()

    def run_due(self) -> int:
        """Run everything that is due now, including work this run makes due (the next holder's notice when
        an offer ends). Production calls this once a minute."""
        ran = 0
        while True:
            moved = self._relay_outbox()
            done = self.worker.run_due()
            ran += done
            if not moved and not done:
                return ran

    def _relay_outbox(self) -> int:
        """Hand outbox rows to the queue, oldest first. A crash after an enqueue and before its row is dropped
        queues that notice twice; the notice keys make that harmless."""
        rows = self.store.outbox_rows()
        for row in rows:
            self.queue.enqueue(row.kind, row.payload, row.run_at)
            with self.store.transaction():
                self.store.drop_outbox(row.id)
        return len(rows)

    # The provider's webhook
    def handle_provider_event(self, event) -> None:
        """A delivery callback: record what happened to an email we sent."""
        self.notices.callback(event)

    # Reads
    def loan(self, loan_id):
        return self.store.loan(loan_id)

    def loans(self, patron_id):
        return self.store.open_loans(patron_id)

    def hold(self, hold_id):
        return self.store.hold(hold_id)

    def notification_log(self):
        return self.store.notifications()


def create_app(clock, provider, *, data_dir=None, store=None, queue=None) -> App:
    """Build the process. Pass `store` and `queue` from an earlier App to restart it over the same systems."""
    if store is None:
        store = Store.load(data_dir) if data_dir is not None else Store()
    if queue is None:
        queue = JobQueue(clock)
    return App(clock, provider, store, queue)
