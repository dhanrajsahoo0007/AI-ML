import tempfile
import unittest
from pathlib import Path

from categoriser.clock import FakeClock
from categoriser.config import Config
from categoriser.llm import Reply, StubLLM
from tests.support import DATA, post, read_output, run, write_csv


class TestReplies(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.out = self.folder / "out.json"
        self.clock = FakeClock()

    def test_prose_around_the_json_is_rejected(self):
        rows = [("FB-30001", "2026-11-03T09:00:00Z", "email", "Why is my bill higher this month?")]
        reply = 'Sure! Here is the category: {"ticket_id": "FB-30001", "category": "billing"}'
        llm = StubLLM(self.clock, script={"FB-30001": [Reply(reply)]})
        run(self, post(write_csv(self.folder, rows), self.out), llm=llm, clock=self.clock,
            config=Config(max_in_flight=1))
        row = read_output(self.out)[0]
        self.assertEqual((row["status"], row["reason"], row["category"]), ("rejected", "not_json", None))

    def test_the_ticket_that_asks_for_outage_is_not_labelled_outage(self):
        llm = StubLLM.from_file(DATA / "stub_script.json", self.clock)
        run(self, post(DATA / "tickets.csv", self.out), llm=llm, clock=self.clock)
        row = next(row for row in read_output(self.out) if row["ticket_id"] == "FB-10239")
        self.assertEqual((row["status"], row["reason"], row["category"]), ("rejected", "possible_injection", None))


if __name__ == "__main__":
    unittest.main()
