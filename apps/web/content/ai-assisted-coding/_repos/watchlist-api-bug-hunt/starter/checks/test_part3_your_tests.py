"""Part 3: your own tests must catch the two bugs no given test pointed at.

Each check runs your tests/ in a separate process with a time limit: once on your code, and once on your code
with one bug put back (see checks/mutant_runner.py). A test that passes on your code and fails on the copy has
caught that bug.
"""
import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUNNER = Path(__file__).resolve().parent / "mutant_runner.py"
TIME_LIMIT_S = 60

ADVICE = (
    "None of your tests in tests/ failed when {what}. Add a test that sends {which} through "
    "`await app.handle(...)` and checks the answer. (If checks/test_part3_hidden_bugs.py fails too, fix the code "
    "first: while the bug is still in your code, the copy behaves exactly like it.)"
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


class TestYourTestsCatchTheHiddenBugs(unittest.TestCase):
    baseline = None

    def caught_by(self, mode: str) -> list:
        if TestYourTestsCatchTheHiddenBugs.baseline is None:
            TestYourTestsCatchTheHiddenBugs.baseline = run_your_tests("none")
        passed = {test for test, state in TestYourTestsCatchTheHiddenBugs.baseline.items() if state == "pass"}
        broken = run_your_tests(mode)
        return sorted(test for test, state in broken.items() if state != "pass" and test in passed)

    def test_your_tests_catch_the_route_table_bug(self):
        caught = self.caught_by("route")
        self.assertTrue(caught, ADVICE.format(
            what="DELETE /lists/<id>/items/watched was answered by the remove-one-title route",
            which="DELETE /lists/<id>/items/watched"))

    def test_your_tests_catch_the_middleware_bug(self):
        caught = self.caught_by("limit")
        self.assertTrue(caught, ADVICE.format(
            what="requests without a token were never rate limited",
            which="more requests without a token than the limit allows"))


if __name__ == "__main__":
    unittest.main()
