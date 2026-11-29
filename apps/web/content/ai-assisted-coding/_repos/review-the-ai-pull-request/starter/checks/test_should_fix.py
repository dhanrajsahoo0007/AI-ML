"""Grader checks for the should-fix findings. Each fails on the PR as opened."""
import ast
import sys
import unittest
from pathlib import Path
from unittest import mock

import relay
from checks._support import ev, rig
from relay.batch_processor import BatchProcessor


class TestPerKeyOrder(unittest.TestCase):
    """README guarantee 3, on the retry path."""

    def test_retry_keeps_per_key_order(self):
        r = rig(batch_size=10)
        r.store.fail_next(1)  # the first batch hits a one-call outage
        for i in range(20):
            r.proc.submit(ev(i, key="acct-7"))
        r.clock.advance(1.0)
        r.proc.tick()
        r.proc.close()
        seqs = [e.seq for e in r.store.rows if e.key == "acct-7"]
        self.assertEqual(seqs, list(range(20)))


class TestRetryPolicy(unittest.TestCase):
    """README guarantee 6: at most 3 attempts, backoff from 50 ms, then dead-letter."""

    def test_three_attempts_with_backoff_then_dead_letter(self):
        r = rig(batch_size=10)
        r.store.fail_next(10_000)  # a long outage
        for i in range(10):
            r.proc.submit(ev(i))
        for _ in range(20):
            r.clock.advance(0.01)
            r.proc.tick()
        self.assertEqual(r.store.calls, 3)
        self.assertEqual(r.clock.sleeps, [0.05, 0.1])
        self.assertEqual(r.dlq.ids("store_unavailable"), [f"e{i}" for i in range(10)])


class TestValidation(unittest.TestCase):
    """README guarantee 4: invalid events are refused at submit, using relay.events.validate."""

    def test_oversized_event_is_refused_at_submit(self):
        r = rig()
        self.assertFalse(r.proc.submit(ev(1, payload={"blob": "x" * 5000})))
        self.assertEqual(r.metrics.get("rejected"), 1)

    def test_negative_seq_is_refused_at_submit(self):
        r = rig()
        self.assertFalse(r.proc.submit(ev(1, seq=-1)))


class TestFlushInterval(unittest.TestCase):
    """README guarantee 5 and the PR's own flush_interval_ms setting."""

    def test_partial_batch_written_within_flush_interval(self):
        r = rig(batch_size=50, flush_interval_ms=50)
        r.proc.submit(ev(1))
        r.clock.advance(0.06)
        r.proc.tick()
        self.assertEqual(r.store.ids(), ["e1"])


class TestDependencies(unittest.TestCase):
    """Relay ships with the standard library only. Every import must resolve to stdlib or relay."""

    def test_relay_imports_only_stdlib_and_relay(self):
        allowed = set(sys.stdlib_module_names) | {"relay"}
        found = []
        for path in sorted(Path(relay.__file__).parent.glob("*.py")):
            for node in ast.walk(ast.parse(path.read_text())):
                names = []
                if isinstance(node, ast.Import):
                    names = [a.name for a in node.names]
                elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                    names = [node.module]
                found += [f"{path.name}: {n}" for n in names if n.split(".")[0] not in allowed]
        self.assertEqual(found, [])


def _failures_of_repo_suite_with(**patches) -> int:
    """Run tests/test_batch_processor.py against a broken BatchProcessor; count failures."""
    suite = unittest.defaultTestLoader.loadTestsFromName("tests.test_batch_processor")
    result = unittest.TestResult()
    with mock.patch.multiple(BatchProcessor, **patches):
        suite.run(result)
    return len(result.failures) + len(result.errors)


_ORIGINAL_WRITE = BatchProcessor._write


def _write_twice(self, batch):
    _ORIGINAL_WRITE(self, batch)
    _ORIGINAL_WRITE(self, batch)


def _close_without_draining(self):
    self._closed = True


class TestRepoTestsCatchBugs(unittest.TestCase):
    """'All tests pass' only counts if the tests fail when the code is broken (mutation check)."""

    def test_suite_fails_when_every_batch_is_written_twice(self):
        self.assertGreater(_failures_of_repo_suite_with(_write=_write_twice), 0)

    def test_suite_fails_when_close_does_not_drain(self):
        self.assertGreater(_failures_of_repo_suite_with(close=_close_without_draining), 0)
