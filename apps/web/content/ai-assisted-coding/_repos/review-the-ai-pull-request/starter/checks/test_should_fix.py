"""Grader checks for the should-fix findings. Each fails on the PR as opened."""
import ast
import sys
import threading
import unittest
from pathlib import Path
from unittest import mock

import relay
from checks._support import ev, rig
from relay.events import validate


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
    """README guarantee 4: an event that fails relay.events.validate is refused by submit()."""

    INVALID = [
        ev(1, payload={"blob": "x" * 5000}),  # payload_too_large
        ev(2, seq=-1),                         # bad_seq
        ev(3, key="k" * 129),                  # key_too_long
    ]

    def test_oversized_event_is_refused_at_submit(self):
        r = rig()
        event = self.INVALID[0]
        self.assertIsNotNone(validate(event))
        self.assertFalse(r.proc.submit(event))
        self.assertEqual(r.metrics.get("rejected"), 1)

    def test_every_invalid_event_is_refused_at_submit(self):
        r = rig()
        for event in self.INVALID:
            self.assertIsNotNone(validate(event))
            self.assertFalse(r.proc.submit(event), event.id)
        r.proc.close()
        self.assertEqual(r.store.rows, [])
        self.assertEqual(r.dlq.entries, [])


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


_SUITE_TIMEOUT_S = 20.0


class _SubmitsTwice:
    """Mutant: every accepted event is submitted twice, so it reaches the store twice."""

    def submit(self, event):
        accepted = super().submit(event)
        if accepted:
            super().submit(event)
        return accepted


class _CloseSkipsDrain:
    """Mutant: close() refuses new events but never writes what is buffered."""

    def close(self):
        self.__dict__["mutant_closed"] = True

    @property
    def closed(self):
        return self.__dict__.get("mutant_closed", False)

    def submit(self, event):
        return False if self.closed else super().submit(event)


def _failures_of_repo_tests_with(mixin) -> int:
    """Run the repo's tests/ in-process with BatchProcessor replaced by a broken subclass.

    The mutant is built on whatever BatchProcessor the code under test defines and is
    injected through the public names relay.batch_processor.BatchProcessor and the
    factory, so no internal of the processor is touched.
    """
    import relay.batch_processor as bp_module
    import relay.factory as factory_module

    real = bp_module.BatchProcessor
    mutant = type("Mutant" + real.__name__, (mixin, real), {})
    saved = {k: v for k, v in sys.modules.items() if k == "tests" or k.startswith("tests.")}
    for k in saved:
        del sys.modules[k]
    top = Path(relay.__file__).resolve().parent.parent
    try:
        with mock.patch.object(bp_module, "BatchProcessor", mutant), \
                mock.patch.object(factory_module, "BatchProcessor", mutant, create=True):
            suite = unittest.defaultTestLoader.discover(str(top / "tests"), top_level_dir=str(top))
            result = unittest.TestResult()
            runner = threading.Thread(target=suite.run, args=(result,), daemon=True)
            runner.start()
            runner.join(timeout=_SUITE_TIMEOUT_S)
            if runner.is_alive():
                raise AssertionError(f"tests/ did not finish in {_SUITE_TIMEOUT_S:.0f}s under a mutant (a test hangs)")
    finally:
        for k in [k for k in sys.modules if k == "tests" or k.startswith("tests.")]:
            del sys.modules[k]
        sys.modules.update(saved)
    return len(result.failures) + len(result.errors)


class TestRepoTestsCatchBugs(unittest.TestCase):
    """'All tests pass' only counts if tests/ fails when the processor is broken (mutation check)."""

    def test_suite_fails_when_every_batch_is_written_twice(self):
        self.assertGreater(_failures_of_repo_tests_with(_SubmitsTwice), 0)

    def test_suite_fails_when_close_does_not_drain(self):
        self.assertGreater(_failures_of_repo_tests_with(_CloseSkipsDrain), 0)
