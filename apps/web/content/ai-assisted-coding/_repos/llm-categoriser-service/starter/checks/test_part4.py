import unittest
from decimal import Decimal

from categoriser.config import Config
from categoriser.llm import Answer, Fail, InvalidRequest, LLMTimeout, ProviderUnavailable, Reply
from checks.support import case, numbered, run_job


def ids(rows) -> list:
    return [row[0] for row in rows]


class TestConcurrency(unittest.TestCase):
    def test_uses_every_slot_and_never_more(self):
        for limit in (2, 3):
            with case(max_in_flight=limit):
                outcome = run_job(self, numbered(3 * limit, 41001), config=Config(max_in_flight=limit),
                                  hold="probe", width=limit)
                self.assertEqual(outcome.body.get("ok"), 3 * limit)
                self.assertLessEqual(outcome.watch.peak, limit, "more calls in flight than max_in_flight")
                self.assertEqual(outcome.watch.peak, limit, "the job never used all max_in_flight slots")

    def test_one_slot_means_one_call_at_a_time(self):
        outcome = run_job(self, numbered(4, 41101), config=Config(max_in_flight=1), hold="probe", width=1)
        self.assertEqual(outcome.watch.peak, 1)
        self.assertEqual(outcome.body.get("ok"), 4)

    def test_the_limit_holds_while_tickets_retry(self):
        rows = numbered(6, 41201)
        script = {ticket_id: [Fail(ProviderUnavailable()), Answer()] for ticket_id in ids(rows)}
        outcome = run_job(self, rows, script=script, config=Config(max_in_flight=2), hold="probe", width=2)
        self.assertEqual(outcome.body.get("ok"), 6)
        self.assertEqual(outcome.body.get("llm_calls"), 12)
        self.assertLessEqual(outcome.watch.peak, 2)

    def test_output_keeps_the_input_order_when_calls_finish_out_of_order(self):
        rows = numbered(9, 41301)
        labels = {ticket_id: ("billing", "outage", "equipment")[n % 3] for n, ticket_id in enumerate(ids(rows))}
        outcome = run_job(self, rows, labels=labels, config=Config(max_in_flight=3), hold="reverse", width=3)
        self.assertNotEqual(outcome.watch.finished, ids(rows), "calls never overlapped, so order was never at risk")
        self.assertEqual([row.get("ticket_id") for row in outcome.output], ids(rows))
        for ticket_id in ids(rows):
            with case(ticket=ticket_id):
                self.assertEqual(outcome.verdict(ticket_id), ("ok", None, labels[ticket_id]))

    def test_failing_tickets_do_not_leak_a_slot(self):
        rows = numbered(6, 41401)
        first, third, fifth = rows[0][0], rows[2][0], rows[4][0]
        script = {first: [Fail(LLMTimeout())], third: [Fail(InvalidRequest("bad"))], fifth: [Reply("not json")]}
        outcome = run_job(self, rows, script=script, config=Config(max_in_flight=2))
        statuses = [outcome.row(ticket_id).get("status") for ticket_id in ids(rows)]
        self.assertEqual(statuses, ["failed", "ok", "failed", "ok", "rejected", "ok"])

    def test_a_job_of_300_tickets_finishes(self):
        outcome = run_job(self, numbered(300, 42001), config=Config(max_in_flight=8))
        self.assertEqual((outcome.body.get("ok"), outcome.body.get("llm_calls")), (300, 300))
        self.assertEqual(sorted(row.get("ticket_id") for row in outcome.output), ids(numbered(300, 42001)))


class TestCounters(unittest.TestCase):
    def test_counters_match_what_the_provider_saw(self):
        rows = numbered(10, 43001)
        t = ids(rows)
        script = {
            t[1]: [Fail(ProviderUnavailable()), Answer()],
            t[3]: [Fail(LLMTimeout())],
            t[5]: [Reply('{"ticket_id": "%s", "category": "refund"}' % t[5])],
            t[7]: [Fail(InvalidRequest("bad"))],
        }
        outcome = run_job(self, rows, script=script, config=Config(max_in_flight=4))
        calls = outcome.stub.calls
        self.assertEqual(len(calls), 13)
        self.assertEqual(outcome.body.get("llm_calls"), len(calls))
        self.assertEqual(outcome.body.get("input_tokens"), sum(call.input_tokens for call in calls))
        self.assertEqual(outcome.body.get("output_tokens"), sum(call.output_tokens for call in calls))
        counts = tuple(outcome.body.get(key) for key in ("rows", "ok", "failed", "rejected"))
        self.assertEqual(counts, (10, 7, 2, 1))

    def test_cost_prices_input_and_output_tokens_at_their_own_rates(self):
        for price_in, price_out in ((Decimal("0.80"), Decimal("4.00")), (Decimal("3.00"), Decimal("15.00"))):
            with case(price_in=price_in, price_out=price_out):
                config = Config(price_in_per_mtok=price_in, price_out_per_mtok=price_out)
                outcome = run_job(self, numbered(5, 43101), config=config)
                calls = outcome.stub.calls
                tokens_in = sum(call.input_tokens for call in calls)
                tokens_out = sum(call.output_tokens for call in calls)
                want = (tokens_in * price_in + tokens_out * price_out) / Decimal(1_000_000)
                cost = outcome.body.get("cost_usd")
                self.assertIsInstance(cost, str)
                self.assertEqual(Decimal(cost), want)


if __name__ == "__main__":
    unittest.main()
