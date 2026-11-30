"""Part 4: your tests must catch LIB-212.

Each check runs your tests/ twice in a separate process with a time limit: once on your code, once on a copy
of the app with the LIB-212 bug put back (see checks/mutant_runner.py). A test that passes on your code and
fails on the copy has caught the bug.
"""
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNNER = Path(__file__).resolve().parent / "mutant_runner.py"
TIME_LIMIT_S = 30

ADVICE = (
    "None of your tests in tests/ failed when the summary ignored {what}. Add an endpoint-level test that "
    "calls create_app(...).handle(...) with {which} on and checks the whole summary, on data where the "
    "filtered and unfiltered summaries differ. (If checks/test_part3_summary.py fails too, fix the code "
    "first: when your code already ignores the filters, this copy behaves exactly like it.)"
)


def run_your_tests(mode: str) -> dict:
    command = [sys.executable, "-I", "-B", str(RUNNER), mode, str(ROOT)]
    try:
        proc = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, timeout=TIME_LIMIT_S)
    except subprocess.TimeoutExpired:
        raise AssertionError(f"tests/ did not finish within {TIME_LIMIT_S} s ({mode}): a test hangs") from None
    lines = [line for line in proc.stdout.splitlines() if line.startswith("@@ROWS@@")]
    if not lines:
        raise AssertionError(f"could not run tests/ ({mode}):\n{proc.stderr[-2000:]}")
    return json.loads(lines[-1][len("@@ROWS@@"):])


class TestYourTestsCatchLib212(unittest.TestCase):
    baseline = None

    def caught_by(self, mode: str) -> list:
        if TestYourTestsCatchLib212.baseline is None:
            TestYourTestsCatchLib212.baseline = run_your_tests("none")
        passed = {test for test, state in TestYourTestsCatchLib212.baseline.items() if state == "pass"}
        broken = run_your_tests(mode)
        return sorted(test for test, state in broken.items() if state != "pass" and test in passed)

    def test_your_tests_fail_when_the_summary_ignores_every_filter(self):
        caught = self.caught_by("every")
        self.assertTrue(caught, ADVICE.format(what="every filter", which="a filter"))

    def test_your_tests_fail_when_the_summary_ignores_the_search_and_dropdowns(self):
        caught = self.caught_by("search")
        self.assertTrue(caught, ADVICE.format(what="q, genre and format", which="the search or a dropdown"))


if __name__ == "__main__":
    unittest.main()
