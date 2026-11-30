import tempfile
import unittest
from pathlib import Path

from categoriser.clock import FakeClock
from categoriser.config import Config
from categoriser.llm import StubLLM
from tests.support import Gate, post, run, write_csv

ROWS = [(f"FB-4{n:04d}", "2026-11-03T10:00:00Z", "chat", f"Message number {n}.") for n in range(1, 9)]


class TestNightlyRun(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.clock = FakeClock()

    def test_calls_run_in_parallel(self):
        gate = Gate(StubLLM(self.clock), width=4)
        run(self, post(write_csv(self.folder, ROWS), self.folder / "out.json"), llm=gate, clock=self.clock,
            config=Config(max_in_flight=4))
        self.assertGreater(gate.peak, 1, "every call ran on its own")
        self.assertLessEqual(gate.peak, 4)

    def test_summary_counts_every_call(self):
        llm = StubLLM(self.clock)
        response = run(self, post(write_csv(self.folder, ROWS[:3]), self.folder / "out.json"), llm=llm,
                       clock=self.clock)
        self.assertEqual(response["body"]["llm_calls"], len(llm.calls))


if __name__ == "__main__":
    unittest.main()
