import json
import unittest

from categoriser.config import Config
from categoriser.llm import Answer, Fail, InvalidRequest, LLMTimeout, ProviderUnavailable, RateLimited
from checks.support import case, rows_for, run_job

ROWS = rows_for([
    ("FB-21001", "I was billed twice this month."),
    ("FB-21002", "No service since the storm."),
    ("FB-21003", "Please close my account at the end of the contract."),
])
LABELS = {"FB-21001": "billing", "FB-21002": "outage", "FB-21003": "cancellation"}


def job(test, script, config=None, rows=ROWS, **options):
    return run_job(test, rows, labels=LABELS, script=script, config=config or Config(max_in_flight=1), **options)


class TestTimeouts(unittest.TestCase):
    def test_every_call_is_sent_with_the_configured_timeout(self):
        outcome = job(self, {}, Config(max_in_flight=1, timeout_s=5.0))
        self.assertEqual(len(outcome.stub.calls), 3)
        for call in outcome.stub.calls:
            with case(ticket=call.ticket_id):
                self.assertIsNotNone(call.timeout_s, "complete() was called without timeout_s, so it waits 600 s")
                self.assertLessEqual(call.timeout_s, 5.0)

    def test_a_reply_slower_than_the_timeout_is_a_timeout(self):
        outcome = job(self, {"FB-21001": [Answer(after_s=30.0)]}, rows=ROWS[:1])
        self.assertEqual(outcome.verdict("FB-21001"), ("failed", "timeout", None))
        self.assertEqual(len(outcome.calls("FB-21001")), 3)
        # Three attempts of 8 s, plus 0.5 s and 1 s of backoff.
        self.assertLessEqual(outcome.clock.now(), 25.5 + 1e-9)

    def test_a_slow_reply_inside_the_timeout_is_kept(self):
        outcome = job(self, {"FB-21001": [Answer(after_s=6.5)]})
        self.assertEqual(outcome.verdict("FB-21001"), ("ok", None, "billing"))
        self.assertEqual(len(outcome.calls("FB-21001")), 1)

    def test_a_timeout_then_an_answer_is_ok_after_one_backoff(self):
        outcome = job(self, {"FB-21001": [Fail(LLMTimeout()), Answer()]})
        self.assertEqual(outcome.verdict("FB-21001"), ("ok", None, "billing"))
        self.assertEqual(len(outcome.calls("FB-21001")), 2)
        self.assertEqual(outcome.clock.sleeps, [0.5])


class TestRetries(unittest.TestCase):
    def test_stops_after_max_attempts_with_doubling_backoff(self):
        outcome = job(self, {"FB-21002": [Fail(ProviderUnavailable())]})
        self.assertEqual(outcome.verdict("FB-21002"), ("failed", "provider_unavailable", None))
        self.assertEqual(len(outcome.calls("FB-21002")), 3)
        self.assertEqual(outcome.clock.sleeps, [0.5, 1.0])

    def test_attempts_and_backoff_come_from_the_config(self):
        for attempts, base, sleeps in ((4, 0.25, [0.25, 0.5, 1.0]), (1, 0.5, [])):
            with case(max_attempts=attempts):
                config = Config(max_in_flight=1, max_attempts=attempts, retry_base_s=base)
                outcome = job(self, {"FB-21002": [Fail(ProviderUnavailable())]}, config)
                self.assertEqual(len(outcome.calls("FB-21002")), attempts)
                self.assertEqual(outcome.clock.sleeps, sleeps)
                self.assertEqual(outcome.verdict("FB-21002"), ("failed", "provider_unavailable", None))

    def test_a_rate_limit_waits_at_least_its_retry_after(self):
        script = {"FB-21001": [Fail(RateLimited(retry_after_s=4.0)), Answer()],
                  "FB-21002": [Fail(RateLimited(retry_after_s=0.1)), Answer()]}
        outcome = job(self, script)
        self.assertEqual(outcome.verdict("FB-21001"), ("ok", None, "billing"))
        self.assertEqual(outcome.verdict("FB-21002"), ("ok", None, "outage"))
        self.assertEqual(outcome.clock.sleeps, [4.0, 0.5])

    def test_a_bad_request_is_not_retried(self):
        outcome = job(self, {"FB-21003": [Fail(InvalidRequest("unknown parameter"))]})
        self.assertEqual(outcome.verdict("FB-21003"), ("failed", "invalid_request", None))
        self.assertEqual(len(outcome.calls("FB-21003")), 1)
        self.assertEqual(outcome.clock.sleeps, [])

    def test_a_message_too_long_for_the_model_fails_after_one_call(self):
        router_log = "Router log follows. " + "ERR 0x1F link down; " * 450
        rows = rows_for([("FB-21011", router_log), ("FB-21012", "My bill is wrong.")])
        outcome = run_job(self, rows, labels={"FB-21012": "billing"})
        self.assertEqual(outcome.verdict("FB-21011"), ("failed", "invalid_request", None))
        self.assertEqual(len(outcome.calls("FB-21011")), 1)
        self.assertEqual(outcome.row("FB-21011")["message"], router_log)
        self.assertEqual(outcome.verdict("FB-21012"), ("ok", None, "billing"))

    def test_the_reason_is_the_kind_of_the_last_error(self):
        script = {"FB-21001": [Fail(ProviderUnavailable()), Fail(RateLimited(retry_after_s=1.0)), Fail(LLMTimeout())]}
        outcome = job(self, script)
        self.assertEqual(outcome.verdict("FB-21001"), ("failed", "timeout", None))


class TestFailedTickets(unittest.TestCase):
    def test_a_failed_ticket_has_no_category_and_the_others_still_succeed(self):
        outcome = job(self, {"FB-21002": [Fail(ProviderUnavailable())]})
        self.assertEqual(outcome.status, 200)
        self.assertEqual(outcome.verdict("FB-21001"), ("ok", None, "billing"))
        self.assertEqual(outcome.verdict("FB-21002"), ("failed", "provider_unavailable", None))
        self.assertEqual(outcome.verdict("FB-21003"), ("ok", None, "cancellation"))
        counts = tuple(outcome.body.get(key) for key in ("rows", "ok", "failed", "rejected"))
        self.assertEqual(counts, (3, 2, 1, 0))

    def test_an_unexpected_error_is_500_and_leaves_the_output_file_alone(self):
        script = {"FB-21002": [Fail(RuntimeError("client bug: unexpected field in the response"))]}
        outcome = job(self, script, existing_output="last night's file\n")
        self.assertEqual(outcome.status, 500)
        self.assertEqual(outcome.body.get("error"), "internal_error")
        self.assertNotIn("Traceback", json.dumps(outcome.body))
        self.assertEqual(outcome.out.read_text(encoding="utf-8"), "last night's file\n")


if __name__ == "__main__":
    unittest.main()
