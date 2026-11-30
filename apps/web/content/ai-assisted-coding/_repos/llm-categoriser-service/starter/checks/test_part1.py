import json
import tempfile
import unittest
from pathlib import Path

from categoriser.clock import FakeClock
from categoriser.config import Config
from categoriser.llm import StubLLM
from checks.support import DATA, call_handle, case, numbered, post, rows_for, run_job, write_csv

SAMPLE_IDS = [f"FB-{n}" for n in range(10231, 10243)]
MOVING_HOUSE = (
    "Hello,\n\nWe move to 14 Alder Row on 1 December. Can the service move with us, and is there a fee?"
    "\n\nThanks, Priya"
)
KEYS = {"ticket_id", "received_at", "channel", "message", "category", "status", "reason"}


def sample_stub(clock):
    return StubLLM.from_file(DATA / "stub_script.json", clock)


def ids(outcome) -> list:
    return [row.get("ticket_id") for row in outcome.output or []]


class TempFolder(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.folder = Path(tmp.name)

    def raw_file(self, data: bytes) -> Path:
        path = self.folder / "raw.csv"
        path.write_bytes(data)
        return path


class TestSampleExport(unittest.TestCase):
    def test_every_ticket_arrives_in_order_with_its_columns(self):
        outcome = run_job(self, input_path=DATA / "tickets.csv", stub=sample_stub)
        self.assertEqual(outcome.status, 200)
        self.assertEqual(ids(outcome), SAMPLE_IDS)
        first = outcome.row("FB-10231")
        self.assertEqual(first["received_at"], "2026-11-02T07:58:12Z")
        self.assertEqual(first["channel"], "chat")
        self.assertEqual(first["message"], "I was charged twice for November, 54.90 each time. Please refund one of them.")
        self.assertEqual(outcome.row("FB-10234")["message"], MOVING_HOUSE)
        self.assertEqual(outcome.row("FB-10242")["category"], "account_access")
        self.assertEqual(outcome.body.get("rows"), 12)

    def test_every_object_has_the_seven_keys(self):
        outcome = run_job(self, input_path=DATA / "tickets.csv", stub=sample_stub)
        for row in outcome.output:
            with case(ticket=row.get("ticket_id")):
                self.assertEqual(set(row), KEYS)


class TestCsvReading(TempFolder):
    def test_a_file_without_a_trailing_newline_keeps_its_last_ticket(self):
        outcome = run_job(self, numbered(3, 11001), csv_options={"trailing_newline": False})
        self.assertEqual(ids(outcome), ["FB-11001", "FB-11002", "FB-11003"])

    def test_blank_lines_are_not_tickets(self):
        data = (b"ticket_id,received_at,channel,message\n"
                b"FB-11011,2026-11-04T08:00:00Z,chat,First.\n\n"
                b"FB-11012,2026-11-04T08:01:00Z,chat,Second.\n\n\n")
        outcome = run_job(self, input_path=self.raw_file(data))
        self.assertEqual(ids(outcome), ["FB-11011", "FB-11012"])

    def test_quotes_commas_and_line_breaks_inside_a_message_survive(self):
        message = 'He said "it\'s fixed", but it is not.\nStill no service, day 3.'
        outcome = run_job(self, rows_for([("FB-11021", message), ("FB-11022", "A plain one.")]))
        self.assertEqual(ids(outcome), ["FB-11021", "FB-11022"])
        self.assertEqual(outcome.row("FB-11021")["message"], message)

    def test_windows_line_endings(self):
        rows = rows_for([("FB-11031", "First, with a comma."), ("FB-11032", "Second.")])
        outcome = run_job(self, rows, csv_options={"line_end": "\r\n"})
        self.assertEqual(ids(outcome), ["FB-11031", "FB-11032"])
        self.assertEqual(outcome.row("FB-11031")["message"], "First, with a comma.")

    def test_a_header_only_file_gives_an_empty_array_and_no_calls(self):
        outcome = run_job(self, [])
        self.assertEqual(outcome.status, 200)
        self.assertEqual(outcome.output, [])
        self.assertEqual(outcome.watch.total, 0)

    def test_the_same_request_twice_gives_the_same_file(self):
        request = post(write_csv(self.folder, numbered(3, 11041)), self.folder / "out.json")
        texts = []
        for _ in range(2):
            clock = FakeClock()
            call_handle(self, request, llm=StubLLM(clock), clock=clock, config=Config(max_in_flight=1))
            texts.append((self.folder / "out.json").read_text(encoding="utf-8"))
        self.assertEqual(texts[0], texts[1])
        self.assertEqual(len(json.loads(texts[1])), 3)


class TestBadRequests(TempFolder):
    def assert_error(self, outcome, status, code):
        self.assertEqual(outcome.status, status, outcome.response)
        self.assertEqual(outcome.body.get("error"), code, outcome.response)
        self.assertEqual(outcome.watch.total, 0, "a bad request must not cost a model call")

    def test_a_missing_input_file_is_404(self):
        outcome = run_job(self, request=post(self.folder / "missing.csv", self.folder / "out.json"))
        self.assert_error(outcome, 404, "input_not_found")
        self.assertFalse((self.folder / "out.json").exists())

    def test_missing_or_malformed_paths_are_400(self):
        good, out = str(write_csv(self.folder, numbered(1, 11051))), str(self.folder / "out.json")
        bodies = [None, "tickets.csv", {}, {"input_path": good}, {"output_path": out},
                  {"input_path": good, "output_path": ""}, {"input_path": 7, "output_path": out},
                  {"input_path": good, "output_path": ["out.json"]}]
        for body in bodies:
            with case(body=body):
                self.assert_error(run_job(self, request={"method": "POST", "body": body}), 400, "bad_request")

    def test_a_request_that_is_not_an_object_is_400(self):
        for request in (None, "POST /v1/categorise", ["POST"]):
            with case(request=request):
                self.assert_error(run_job(self, request=request), 400, "bad_request")

    def test_an_output_folder_that_does_not_exist_is_400(self):
        good = write_csv(self.folder, numbered(2, 11061))
        outcome = run_job(self, request=post(good, self.folder / "no_such_folder" / "out.json"))
        self.assert_error(outcome, 400, "bad_request")

    def test_anything_but_post_is_405(self):
        good = write_csv(self.folder, numbered(2, 11071))
        for method in ("GET", "DELETE"):
            with case(method=method):
                request = {"method": method, "body": {"input_path": str(good), "output_path": str(self.folder / "o.json")}}
                self.assert_error(run_job(self, request=request), 405, "method_not_allowed")

    def test_a_wrong_header_is_bad_csv(self):
        headers = [
            ("ticket_id", "received_at", "channel"),
            ("ticket_id", "received_at", "channel", "text"),
            ("received_at", "ticket_id", "channel", "message"),
            ("ticket_id", "received_at", "channel", "message", "priority"),
        ]
        values = ("FB-11081", "2026-11-04T08:00:00Z", "chat", "Hello.", "high")
        for header in headers:
            with case(header=header):
                path = write_csv(self.folder, [values[: len(header)]], header=header)
                self.assert_error(run_job(self, input_path=path), 400, "bad_csv")

    def test_a_row_with_the_wrong_number_of_fields_is_bad_csv(self):
        fine = ("FB-11090", "2026-11-04T08:00:00Z", "chat", "Fine.")
        for bad in (("FB-11091", "2026-11-04T08:00:00Z", "chat"),
                    ("FB-11091", "2026-11-04T08:00:00Z", "chat", "Hello.", "extra")):
            with case(row=bad):
                self.assert_error(run_job(self, [fine, bad, fine]), 400, "bad_csv")

    def test_a_file_that_is_not_utf8_is_bad_csv(self):
        text = "ticket_id,received_at,channel,message\nFB-11101,2026-11-04T08:00:00Z,chat,Caf\xe9 wifi is down.\n"
        self.assert_error(run_job(self, input_path=self.raw_file(text.encode("latin-1"))), 400, "bad_csv")


if __name__ == "__main__":
    unittest.main()
