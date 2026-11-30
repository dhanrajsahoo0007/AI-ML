"""Part 3: "all tests pass" only counts if tests/ notices when snapshots stop working.

The check runs tests/ twice in this process: once as it is, once with Query.cursor wrapped so every
cursor is live (snapshot=False), as the README says. A test that passes the first time and fails the
second is a test that guards snapshot isolation. There must be at least one.
"""
import contextlib
import sys
import threading
import unittest
from pathlib import Path
from unittest import mock

import rowkit
from rowkit.query import Query

SUITE_TIMEOUT_S = 20.0


def _failing_tests(with_live_snapshots: bool) -> set:
    real_cursor = Query.cursor

    def live_cursor(self, *args, **kwargs):
        kwargs["snapshot"] = False
        return real_cursor(self, *args, **kwargs)

    saved = {k: v for k, v in sys.modules.items() if k == "tests" or k.startswith("tests.")}
    for k in saved:
        del sys.modules[k]
    top = Path(rowkit.__file__).resolve().parent.parent
    result = unittest.TestResult()
    try:
        patch = mock.patch.object(Query, "cursor", live_cursor) if with_live_snapshots else contextlib.nullcontext()
        with patch:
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
    def test_suite_fails_when_snapshots_see_live_rows(self):
        as_given = _failing_tests(with_live_snapshots=False)
        live = _failing_tests(with_live_snapshots=True)
        self.assertTrue(live - as_given,
                        "with every snapshot cursor turned into a live cursor, no test in tests/ starts failing: "
                        "nothing there writes to the table between opening a snapshot and reading it")
