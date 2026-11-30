import tempfile
import unittest
from pathlib import Path

from categoriser.clock import FakeClock
from categoriser.config import Config
from categoriser.llm import Answer, Fail, LLMTimeout, StubLLM
from tests.support import post, read_output, run, write_csv

ROWS = [
    ("FB-20001", "2026-11-03T08:00:00Z", "chat", "I was billed for a month I had cancelled."),
    ("FB-20002", "2026-11-03T08:05:00Z", "app", "No service at all since last night."),
]
LABELS = {"FB-20001": "billing", "FB-20002": "outage"}


class TestCallsThatFail(unittest.TestCase):
    def job(self, script):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        out = Path(tmp.name) / "out.json"
        clock = FakeClock()
        llm = StubLLM(clock, labels=LABELS, script=script)
        response = run(self, post(write_csv(tmp.name, ROWS), out), llm=llm, clock=clock,
                       config=Config(max_in_flight=1))
        rows = {row["ticket_id"]: row for row in read_output(out)}
        return response, rows, llm

    def test_a_timeout_is_retried(self):
        _, rows, llm = self.job({"FB-20001": [Fail(LLMTimeout()), Answer()]})
        self.assertEqual(rows["FB-20001"]["status"], "ok")
        self.assertEqual(rows["FB-20001"]["category"], "billing")
        self.assertEqual(len(llm.calls_for("FB-20001")), 2)

    def test_a_ticket_that_never_answers_is_marked_failed(self):
        response, rows, _ = self.job({"FB-20001": [Fail(LLMTimeout())]})
        self.assertEqual(response["status"], 200)
        self.assertEqual(rows["FB-20001"]["status"], "failed")
        self.assertIsNone(rows["FB-20001"]["category"])
        self.assertEqual(rows["FB-20001"]["reason"], "timeout")
        self.assertEqual(rows["FB-20002"]["status"], "ok")


if __name__ == "__main__":
    unittest.main()
