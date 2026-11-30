"""Helpers for the grader checks. They use only the names under "Interface the grader relies on"."""
from __future__ import annotations

import csv
import io
import json
import re
import tempfile
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

from categoriser.clock import FakeClock
from categoriser.config import Config
from categoriser.handler import handle
from categoriser.llm import StubLLM

DATA = Path(__file__).resolve().parent.parent / "data"
UNSET = object()
HEADER = ("ticket_id", "received_at", "channel", "message")
TICKET = re.compile(r"FB-\d{5}")


class Runaway(BaseException):
    """Stops a job that makes far more calls than a correct one could, or a held call that never gets its turn.

    A BaseException, so a broad `except Exception` in the code under test cannot swallow it.
    """


def rows_for(ids_and_messages, channel="chat") -> list[tuple]:
    return [(ticket_id, "2026-11-04T08:00:00Z", channel, message) for ticket_id, message in ids_and_messages]


def numbered(count: int, first: int) -> list[tuple]:
    return rows_for((f"FB-{first + n}", f"Message {n} about the service.") for n in range(count))


def write_csv(folder, rows, *, trailing_newline=True, line_end="\n", header=HEADER) -> Path:
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator=line_end)
    writer.writerow(header)
    writer.writerows(rows)
    text = buffer.getvalue()
    if not trailing_newline:
        text = text[: -len(line_end)]
    path = Path(folder) / "tickets.csv"
    path.write_bytes(text.encode("utf-8"))
    return path


def post(input_path, output_path) -> dict:
    return {"method": "POST", "body": {"input_path": str(input_path), "output_path": str(output_path)}}


def call_handle(test, request, *, llm, clock, config=None, timeout=8.0) -> dict:
    """Run handle() on a real thread with a timeout: a crash or a hang fails the check with a message."""
    box = {}

    def target():
        try:
            box["response"] = handle(request, llm=llm, clock=clock, config=config)
        except BaseException as exc:  # reported on the test thread below
            box["error"] = exc

    thread = threading.Thread(target=target, daemon=True)
    thread.start()
    thread.join(timeout)
    if thread.is_alive():
        test.fail(f"handle() did not return within {timeout} s: a deadlock, or a slot never given back?")
    if "error" in box:
        test.fail(f"handle() raised {type(box['error']).__name__}: {box['error']}")
    response = box["response"]
    test.assertIsInstance(response, dict, "handle() must return a dict")
    return response


class Watch:
    """Wraps the stub as the model client. Counts calls in flight on real threads and can hold calls so they overlap.

    hold=None       calls pass straight through.
    hold="probe"    each call waits (real time, at most HOLD_S) for one call more than `width` to arrive. A job that
                    allows too many calls at once shows it, and so does a job that never uses all `width` slots.
    hold="reverse"  calls queue until `width` are waiting (or the oldest has waited HOLD_S), then run one at a time,
                    highest ticket id first, so calls finish in a different order from the input.
    """

    HOLD_S = 0.2
    MAX_WAIT_S = 5.0

    def __init__(self, inner, *, hold=None, width=1, valve=400):
        self.inner = inner
        self.hold = hold
        self.width = width
        self.valve = valve
        self.total = 0
        self.in_flight = 0
        self.peak = 0
        self.finished: list = []  # ticket ids, in the order their calls returned or raised
        self._cond = threading.Condition()
        self._waiting: dict[int, tuple[str, float]] = {}
        self._running = 0
        self._seq = 0

    def complete(self, **kwargs):
        found = TICKET.search(kwargs.get("user") or "")
        ticket_id = found.group(0) if found else None
        with self._cond:
            self.total += 1
            if self.total > self.valve:
                raise Runaway(f"more than {self.valve} calls: a retry loop that never stops?")
            self.in_flight += 1
            self.peak = max(self.peak, self.in_flight)
            self._cond.notify_all()
            if self.hold == "probe":
                self._wait_until(lambda: self.in_flight > self.width, self.HOLD_S)
            elif self.hold == "reverse":
                self._take_turn(ticket_id or "")
        try:
            return self.inner.complete(**kwargs)
        finally:
            with self._cond:
                self.in_flight -= 1
                if self.hold == "reverse":
                    self._running -= 1
                self.finished.append(ticket_id)
                self._cond.notify_all()

    def _wait_until(self, done, limit):
        deadline = time.monotonic() + limit
        while not done():
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                return
            self._cond.wait(remaining)

    def _take_turn(self, ticket_id):
        self._seq += 1
        me = self._seq
        self._waiting[me] = (ticket_id, time.monotonic())
        self._cond.notify_all()
        start = time.monotonic()
        while not (self._running == 0 and self._next() == me):
            if time.monotonic() - start > self.MAX_WAIT_S:
                del self._waiting[me]
                self.in_flight -= 1
                raise Runaway(f"a held call waited {self.MAX_WAIT_S} s: calls are not finishing")
            self._cond.wait(0.01)
        del self._waiting[me]
        self._running += 1

    def _next(self):
        if not self._waiting:
            return None
        oldest = min(arrived for _, arrived in self._waiting.values())
        if len(self._waiting) < self.width and time.monotonic() - oldest < self.HOLD_S:
            return None
        return max(self._waiting, key=lambda seq: (self._waiting[seq][0], seq))


@dataclass
class Outcome:
    response: dict
    output: list | None
    stub: StubLLM
    watch: Watch
    clock: FakeClock
    out: Path

    @property
    def status(self) -> int:
        return self.response.get("status")

    @property
    def body(self) -> dict:
        return self.response.get("body") or {}

    @property
    def by_id(self) -> dict:
        return {row.get("ticket_id"): row for row in self.output or []}

    def row(self, ticket_id) -> dict:
        row = self.by_id.get(ticket_id)
        if row is None:
            raise AssertionError(f"{ticket_id} is not in the output file")
        return row

    def verdict(self, ticket_id) -> tuple:
        row = self.row(ticket_id)
        return row.get("status"), row.get("reason"), row.get("category")

    def calls(self, ticket_id) -> list:
        return [call for call in self.stub.calls if call.ticket_id == ticket_id]


def run_job(test, rows=None, *, input_path=None, labels=None, script=None, config=None, hold=None, width=1,
            csv_options=None, request=UNSET, stub=None, existing_output=None, timeout=8.0) -> Outcome:
    """Write `rows` as an export, run handle() once against a watched stub, and read the output file back."""
    tmp = tempfile.TemporaryDirectory()
    test.addCleanup(tmp.cleanup)
    folder = Path(tmp.name)
    if input_path is None and rows is not None:
        input_path = write_csv(folder, rows, **(csv_options or {}))
    out = folder / "out.json"
    if existing_output is not None:
        out.write_text(existing_output, encoding="utf-8")
    clock = FakeClock()
    stub = stub(clock) if stub else StubLLM(clock, labels=labels, script=script)
    watch = Watch(stub, hold=hold, width=width)
    config = config if config is not None else Config(max_in_flight=1)
    if request is UNSET:
        request = post(input_path, out)
    response = call_handle(test, request, llm=watch, clock=clock, config=config, timeout=timeout)
    output = None
    if out.exists() and out.read_text(encoding="utf-8") != existing_output:
        try:
            output = json.loads(out.read_text(encoding="utf-8"))
        except ValueError as exc:
            test.fail(f"the output file is not valid JSON: {exc}")
        test.assertIsInstance(output, list, "the output file must hold a JSON array")
    return Outcome(response, output, stub, watch, clock, out)


@contextmanager
def case(**labels):
    """Like TestCase.subTest, but a failure fails the test itself, so every test runner counts it."""
    try:
        yield
    except AssertionError as exc:
        raise AssertionError(f"{labels}: {exc}") from None
