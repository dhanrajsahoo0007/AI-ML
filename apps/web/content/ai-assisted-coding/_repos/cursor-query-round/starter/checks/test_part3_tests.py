"""Part 3: "all tests pass" only counts if tests/ notices when a snapshot is taken too late.

The check runs tests/ twice in this process: once as it is, and once with Query.cursor wrapped so that a
snapshot cursor takes its snapshot at its first read instead of when cursor() returns (README). A test
that passes the first time and fails the second writes between opening a snapshot and reading it, which is
what guards isolation. There must be at least one.

The wrapper opens the real cursor at once too, and closes it, so a bad token still fails at cursor().
It works the same whether snapshots copy rows or keep row versions.
"""
import sys
import threading
import unittest
from pathlib import Path
from unittest import mock

import rowkit
from rowkit.query import Query

SUITE_TIMEOUT_S = 20.0


class _LateSnapshot:
    """Mutant cursor: opens the real snapshot cursor on the first call to any method."""

    def __init__(self, open_real):
        self._open_real = open_real
        self._real = None

    def _cursor(self):
        if self._real is None:
            self._real = self._open_real()
        return self._real

    def peek(self):
        return self._cursor().peek()

    def fetch_one(self):
        return self._cursor().fetch_one()

    def fetch_many(self, n):
        return self._cursor().fetch_many(n)

    def __iter__(self):
        return self

    def __next__(self):
        return next(self._cursor())

    def resume_token(self):
        return self._cursor().resume_token()

    def close(self):
        self._cursor().close()

    @property
    def closed(self):
        return self._cursor().closed

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def _failing_tests(late_snapshots: bool) -> set:
    real_cursor = Query.cursor

    def late_cursor(self, *args, **kwargs):
        if not kwargs.get("snapshot"):
            return real_cursor(self, *args, **kwargs)
        real_cursor(self, *args, **kwargs).close()   # errors such as a bad token still surface at open
        return _LateSnapshot(lambda: real_cursor(self, *args, **kwargs))

    saved = {k: v for k, v in sys.modules.items() if k == "tests" or k.startswith("tests.")}
    for k in saved:
        del sys.modules[k]
    top = Path(rowkit.__file__).resolve().parent.parent
    result = unittest.TestResult()
    try:
        with mock.patch.object(Query, "cursor", late_cursor if late_snapshots else real_cursor):
            suite = unittest.defaultTestLoader.discover(str(top / "tests"), top_level_dir=str(top))
            runner = threading.Thread(target=suite.run, args=(result,), daemon=True)
            runner.start()
            runner.join(SUITE_TIMEOUT_S)
            if runner.is_alive():
                raise AssertionError(f"tests/ did not finish in {SUITE_TIMEOUT_S:.0f}s (a test hangs)")
    finally:
        for k in [k for k in sys.modules if k == "tests" or k.startswith("tests.")]:
            del sys.modules[k]
        sys.modules.update(saved)
    return {test.id() for test, _ in result.failures + result.errors}


class TestRepoTestsCatchBugs(unittest.TestCase):
    def test_suite_fails_when_snapshots_are_taken_late(self):
        as_given = _failing_tests(late_snapshots=False)
        late = _failing_tests(late_snapshots=True)
        self.assertTrue(late - as_given,
                        "with every snapshot taken at its first read instead of at open, no test in tests/ starts "
                        "failing: nothing there writes to the table between opening a snapshot and reading it")
