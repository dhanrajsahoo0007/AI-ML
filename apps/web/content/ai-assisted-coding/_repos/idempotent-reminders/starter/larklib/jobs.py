"""The job queue and its worker. Production runs a Redis-backed queue with one worker process; this in-memory
version keeps the same contract, plus switches that make it fail on purpose.

How it behaves (production does the same):
- `enqueue(kind, payload, run_at)` adds a job that runs at `run_at` or later. Payloads are plain JSON values.
- The worker leases a due job, runs the handler for its kind, then acks it. Delivery is at least once: the
  same piece of work can reach a handler more than once.
- Every attempt is its own job with its own id. A retry, or a job whose worker died, comes back as a NEW job
  (new id, `attempt` + 1). The old one stays in `jobs()` as history.
- A worker that dies leaves its job leased. The lease runs out after LEASE, or at once when a new worker calls
  `release_leases()` on start.
- A handler that raises is retried after 1, 2, 4, then 8 minutes. After the fifth attempt the job is buried
  (state "dead") for an operator to look at.
"""
from __future__ import annotations

import threading
from dataclasses import dataclass
from datetime import datetime, timedelta

from .errors import RetryLater, WorkerCrash

LEASE = timedelta(minutes=5)
BACKOFF_MINUTES = (1, 2, 4, 8)
MAX_ATTEMPTS = 5


@dataclass
class Job:
    id: str
    kind: str
    payload: dict
    run_at: datetime
    attempt: int = 1
    state: str = "ready"  # ready | leased | done | failed | dead
    lease_until: datetime | None = None
    error: str | None = None


class JobQueue:
    def __init__(self, clock):
        self.clock = clock
        self._jobs: list[Job] = []
        self._made = 0
        self._lock = threading.Lock()
        self._crash_before_ack = 0
        self._crash_on_enqueue = 0

    def enqueue(self, kind: str, payload: dict, run_at: datetime) -> Job:
        with self._lock:
            if self._crash_on_enqueue:
                self._crash_on_enqueue -= 1
                raise WorkerCrash(f"the process died while enqueueing a {kind} job")
            return self._add(kind, payload, run_at, 1)

    def lease_next(self) -> Job | None:
        """Lease the job that has been due longest (ties: the older job), or return None if nothing is due."""
        with self._lock:
            now = self.clock.now()
            for job in [j for j in self._jobs if j.state == "leased" and j.lease_until <= now]:
                self._again(job, now, "lease ran out: its worker died")
            due = [j for j in self._jobs if j.state == "ready" and j.run_at <= now]
            if not due:
                return None
            job = min(due, key=lambda j: j.run_at)
            job.state, job.lease_until = "leased", now + LEASE
            return job

    def ack(self, job: Job) -> None:
        with self._lock:
            if self._crash_before_ack:
                self._crash_before_ack -= 1
                raise WorkerCrash(f"the worker died after running {job.id} and before acking it")
            job.state, job.lease_until = "done", None

    def retry(self, job: Job, delay: timedelta, error: str) -> Job | None:
        """Close this attempt and queue the next one after `delay`. Returns None when the job is buried instead."""
        with self._lock:
            return self._again(job, self.clock.now() + delay, error)

    def release_leases(self) -> None:
        """For a worker that is starting: anything still leased belonged to a worker that died."""
        with self._lock:
            now = self.clock.now()
            for job in [j for j in self._jobs if j.state == "leased"]:
                self._again(job, now, "released on start: its worker died")

    def jobs(self, state: str | None = None) -> list[Job]:
        with self._lock:
            return [j for j in self._jobs if state in (None, j.state)]

    def crash_before_ack(self, times: int = 1) -> None:
        """Test switch: the next `times` acks raise WorkerCrash, and those jobs stay leased."""
        self._crash_before_ack += times

    def crash_on_enqueue(self, times: int = 1) -> None:
        """Test switch: the next `times` enqueues raise WorkerCrash before the job is added."""
        self._crash_on_enqueue += times

    def _add(self, kind: str, payload: dict, run_at: datetime, attempt: int) -> Job:
        self._made += 1
        job = Job(f"j{self._made}", kind, dict(payload), run_at, attempt)
        self._jobs.append(job)
        return job

    def _again(self, job: Job, run_at: datetime, error: str) -> Job | None:
        job.state, job.lease_until, job.error = "failed", None, error
        if job.attempt >= MAX_ATTEMPTS:
            job.state = "dead"
            return None
        return self._add(job.kind, job.payload, run_at, job.attempt + 1)


class Worker:
    """Runs due jobs one at a time. Production calls run_due() once a minute."""

    BATCH = 500  # at most this many jobs per run_due() call, as in production

    def __init__(self, queue: JobQueue, handlers: dict):
        self.queue = queue
        self.handlers = handlers  # job kind -> callable(job)

    def run_due(self) -> int:
        """Run every job that is due now, oldest first, and return how many ran. WorkerCrash is not caught."""
        ran = 0
        while ran < self.BATCH:
            job = self.queue.lease_next()
            if job is None:
                break
            ran += 1
            try:
                self.handlers[job.kind](job)
            except RetryLater as exc:
                self.queue.retry(job, exc.delay or backoff(job.attempt), str(exc))
            except Exception as exc:  # a bug, or an outage nobody turned into RetryLater: try again later
                self.queue.retry(job, backoff(job.attempt), f"{type(exc).__name__}: {exc}")
            else:
                self.queue.ack(job)
        return ran


def backoff(attempt: int) -> timedelta:
    return timedelta(minutes=BACKOFF_MINUTES[min(attempt, len(BACKOFF_MINUTES)) - 1])
