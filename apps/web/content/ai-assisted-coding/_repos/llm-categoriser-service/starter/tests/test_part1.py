import tempfile
import unittest
from pathlib import Path

from categoriser.clock import FakeClock
from categoriser.config import Config
from categoriser.llm import StubLLM
from tests.support import DATA, post, read_output, run


class TestSampleExport(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)
        self.out = self.folder / "tickets.json"
        self.clock = FakeClock()
        self.llm = StubLLM.from_file(DATA / "stub_script.json", self.clock)

    def test_every_ticket_reaches_the_output(self):
        response = run(self, post(DATA / "tickets.csv", self.out), llm=self.llm, clock=self.clock,
                       config=Config(max_in_flight=1))
        self.assertEqual(response["status"], 200)
        ids = [row["ticket_id"] for row in read_output(self.out)]
        self.assertEqual(ids, [f"FB-{n}" for n in range(10231, 10243)])

    def test_tickets_get_the_models_category(self):
        run(self, post(DATA / "tickets.csv", self.out), llm=self.llm, clock=self.clock)
        rows = {row["ticket_id"]: row for row in read_output(self.out)}
        self.assertEqual(rows["FB-10231"]["category"], "billing")
        self.assertEqual(rows["FB-10236"]["category"], "equipment")

    def test_a_missing_input_file_is_404(self):
        response = run(self, post(self.folder / "missing.csv", self.out), llm=self.llm, clock=self.clock)
        self.assertEqual(response["status"], 404)


if __name__ == "__main__":
    unittest.main()
