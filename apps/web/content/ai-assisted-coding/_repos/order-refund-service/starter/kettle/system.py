"""Wires both services, the network, the stores and the clock together. Tests, checks and the demo start here.

    python3 -m kettle.system      replays ticket SUP-2291 on the fake network and prints the event log
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from kettle.clock import FakeClock
from kettle.net import FakeNetwork
from kettle.orders import OrderStore, load_data
from kettle.payments import PaymentsService
from kettle.payments_client import PaymentsClient
from kettle.storage import Database, EventLog
from kettle.support import SupportService, Ticket

INCIDENT_AT = datetime(2026, 11, 17, 19, 52, 10, tzinfo=timezone.utc).timestamp()


@dataclass
class System:
    clock: FakeClock
    events: EventLog
    network: FakeNetwork
    orders: OrderStore
    payments: PaymentsService
    support_db: Database
    support: SupportService | None = None

    def restart_support(self) -> SupportService:
        """The support worker died and started again: a new SupportService over the same support database.
        Whatever the old one held only in memory is gone."""
        client = PaymentsClient(self.network, self.clock, self.events)
        self.support = SupportService(self.orders, self.support_db, client, self.clock, self.events)
        return self.support


def build_system(orders: list[dict] | None = None, customers: list[dict] | None = None,
                 start: float | None = None) -> System:
    data = load_data() if orders is None or customers is None else {}
    store = OrderStore.from_json({"orders": data["orders"] if orders is None else orders,
                                  "customers": data["customers"] if customers is None else customers})
    clock = FakeClock() if start is None else FakeClock(start)
    events = EventLog(clock)
    network = FakeNetwork(clock, events)
    payments = PaymentsService(clock, events)
    for order in store.all_orders():
        payments.add_charge(order.payment_id, order.order_id, order.paid)
    system = System(clock, events, network, store, payments, Database())
    system.restart_support()
    network.register("payments", payments.handle)
    network.register("support", lambda req: system.support.handle(req))
    return system


def replay_incident() -> list[str]:
    """SUP-2291 on the fake network: the first refund call reaches payments, then its answer is lost."""
    system = build_system(start=INCIDENT_AT)
    system.network.inject("payments", "timeout_after", method="POST", path="/refunds")
    system.support.handle_ticket(Ticket("SUP-2291", "K-10482", never_arrived=True))
    return system.events.lines()


if __name__ == "__main__":
    print("\n".join(replay_incident()))
