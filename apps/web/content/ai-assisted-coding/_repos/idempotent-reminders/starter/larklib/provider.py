"""The email provider, faked. Production calls the provider's HTTP API; this fake keeps its contract.

From the provider's API docs:
- send(to, subject, body, reference=None, tags=None) returns the new message's id. Every call the provider
  accepts sends one email. It does NOT de-duplicate: two calls are two emails, whatever the reference says.
- reference: any string you choose. It is stored on the message and comes back in callbacks.
  find(reference) returns the id of the first accepted message with that reference, or None.
- tags: a small dict stored on the message, for reports and support searches.
- Errors: ProviderUnavailable (nothing was sent), ProviderTimeout (no answer in time: the email may or may
  not have gone out), AddressRejected (the provider will never send to that address).
- Callbacks: some time after it accepts a message, the provider posts an event to our webhook: "delivered",
  or "bounced" when the recipient's mail server refused it. An event can arrive more than once.

Test switches: fail_next, timeout_next, crash_after_accept, reject, bounce, duplicate_callbacks.
"""
from __future__ import annotations

import threading
from dataclasses import dataclass
from datetime import datetime

from .errors import AddressRejected, ProviderTimeout, ProviderUnavailable, WorkerCrash


@dataclass(frozen=True)
class Message:
    id: str
    to: str
    subject: str
    body: str
    reference: str | None
    tags: dict
    at: datetime


@dataclass(frozen=True)
class ProviderEvent:
    type: str  # "delivered" or "bounced"
    message_id: str
    reference: str | None
    at: datetime


class FakeEmailProvider:
    def __init__(self, clock):
        self.clock = clock
        self.sent: list[Message] = []  # every accepted email, in order: what reached a patron's inbox or bounced
        self.calls = 0  # every send() call, accepted or not
        self.duplicate_callbacks = False  # test switch: post every callback twice
        self._events: list[ProviderEvent] = []
        self._faults: list[str] = []
        self._rejected: set[str] = set()
        self._bouncing: set[str] = set()
        self._lock = threading.Lock()

    def send(self, to, subject: str, body: str, reference: str | None = None, tags: dict | None = None) -> str:
        with self._lock:
            self.calls += 1
            if not to or to in self._rejected:
                raise AddressRejected(f"the provider will not send to {to!r}")
            fault = self._faults.pop(0) if self._faults else None
            if fault == "unavailable":
                raise ProviderUnavailable("503 Service Unavailable")
            if fault == "timeout-before":
                raise ProviderTimeout("no answer after 10 s")
            message = self._accept(to, subject, body, reference, tags)
            if fault == "timeout-after":
                raise ProviderTimeout("no answer after 10 s")
            if fault == "crash":
                raise WorkerCrash("the process died before the provider's answer arrived")
            return message.id

    def find(self, reference: str) -> str | None:
        with self._lock:
            return next((m.id for m in self.sent if reference is not None and m.reference == reference), None)

    def pop_events(self) -> list[ProviderEvent]:
        """The callbacks the provider has posted since the last call, oldest first."""
        with self._lock:
            events, self._events = self._events, []
            return events

    # Test switches
    def fail_next(self, times: int = 1) -> None:
        """The next `times` sends raise ProviderUnavailable. Nothing is sent."""
        self._faults += ["unavailable"] * times

    def timeout_next(self, times: int = 1, accepted: bool = True) -> None:
        """The next `times` sends raise ProviderTimeout, after sending the email when `accepted` is true."""
        self._faults += ["timeout-after" if accepted else "timeout-before"] * times

    def crash_after_accept(self, times: int = 1) -> None:
        """The next `times` sends deliver the email, then raise WorkerCrash before returning."""
        self._faults += ["crash"] * times

    def reject(self, address: str) -> None:
        self._rejected.add(address)

    def bounce(self, address: str) -> None:
        self._bouncing.add(address)

    def _accept(self, to, subject, body, reference, tags) -> Message:
        message = Message(f"m{len(self.sent) + 1}", to, subject, body, reference, dict(tags or {}), self.clock.now())
        self.sent.append(message)
        kind = "bounced" if to in self._bouncing else "delivered"
        event = ProviderEvent(kind, message.id, reference, message.at)
        self._events += [event, event] if self.duplicate_callbacks else [event]
        return message
