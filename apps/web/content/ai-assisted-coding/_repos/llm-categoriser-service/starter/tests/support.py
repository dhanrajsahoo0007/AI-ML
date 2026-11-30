"""Helpers for the tests we wrote for you."""
from __future__ import annotations

import csv
import io
import json
import threading
import time
from pathlib import Path

from categoriser.handler import handle

DATA = Path(__file__).resolve().parent.parent / "data"


def post(input_path, output_path) -> dict:
    return {"method": "POST", "body": {"input_path": str(input_path), "output_path": str(output_path)}}


def write_csv(folder, rows) -> Path:
    """Write an export with the four columns and a newline at the end."""
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(("ticket_id", "received_at", "channel", "message"))
    writer.writerows(rows)
    path = Path(folder) / "tickets.csv"
    path.write_bytes(buffer.getvalue().encode("utf-8"))
    return path


def read_output(path) -> list[dict]:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def run(test, request, *, llm, clock, config=None, timeout=8.0) -> dict:
    """Call handle() on a real thread, so a crash or a hang fails the test with a message."""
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
        test.fail(f"handle() did not return within {timeout} s")
    if "error" in box:
        test.fail(f"handle() raised {type(box['error']).__name__}: {box['error']}")
    return box["response"]


class Gate:
    """Wraps a model client. Each call waits, for at most 0.2 s of real time, until `width` calls are in flight
    together, so a job that runs calls in parallel can show it. `peak` is the most calls seen in flight at once."""

    def __init__(self, inner, width: int) -> None:
        self.inner = inner
        self.width = width
        self.in_flight = 0
        self.peak = 0
        self._cond = threading.Condition()

    def complete(self, **kwargs):
        with self._cond:
            self.in_flight += 1
            self.peak = max(self.peak, self.in_flight)
            self._cond.notify_all()
            deadline = time.monotonic() + 0.2
            while self.in_flight < self.width:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    break
                self._cond.wait(remaining)
        try:
            return self.inner.complete(**kwargs)
        finally:
            with self._cond:
                self.in_flight -= 1
                self._cond.notify_all()
