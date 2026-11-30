"""Races, run on real threads. The gate clock holds the first operation at the moment it asks for the time, a
second operation runs meanwhile, then the first is let go. Any correct locking design passes; every wait has a
timeout."""
import unittest

from fernpay import PaymentsService
from checks.support import GateClock, app_with, assert_audited, assert_money, post, race


class TestRaces(unittest.TestCase):
    def test_two_payments_racing_on_one_sender_cannot_overdraw(self):
        clock = GateClock()
        app = app_with(clock, noor="30.00", tomas=None, wren=None)
        first, second = race(self, clock,
                             lambda: app.pay("noor", "tomas", "20.00"),
                             lambda: app.pay("noor", "wren", "20.00"))
        self.assertEqual(sorted([first[0], second[0]]), ["insufficient_funds", "ok"])
        assert_money(self, app.balance("noor"), "10.00")
        assert_audited(self, app, "noor", "tomas", "wren")

    def test_a_retry_that_arrives_while_the_first_attempt_runs_does_not_pay_twice(self):
        clock = GateClock()
        app = app_with(clock, noor="100.00", tomas=None)
        service = PaymentsService(app)
        first, second = race(self, clock,
                             lambda: service.handle(post("noor", {"to": "tomas", "amount": "25.00"}, key="slow-1")),
                             lambda: service.handle(post("noor", {"to": "tomas", "amount": "25.00"}, key="slow-1")))
        self.assertEqual((first[0], second[0]), ("ok", "ok"), "handle raised instead of answering")
        done, other = sorted([first[1], second[1]], key=lambda response: response["status"])
        self.assertEqual(done["status"], 201)
        if other["status"] == 201:
            self.assertEqual(other["body"]["id"], done["body"]["id"])
        else:
            self.assertEqual((other["status"], other["body"].get("error")), (409, "request_in_progress"))
        assert_money(self, app.balance("noor"), "75.00")
        self.assertEqual(len(app.history("tomas")), 1)

    def test_two_accepts_of_one_request_pay_once(self):
        clock = GateClock()
        app = app_with(clock, noor=None, tomas="50.00")
        request_id = app.request_payment("noor", "tomas", "30.00", note="festival")
        first, second = race(self, clock,
                             lambda: app.respond(request_id, "tomas", True),
                             lambda: app.respond(request_id, "tomas", True))
        self.assertEqual(sorted([first[0], second[0]]), ["not_pending", "ok"])
        assert_money(self, app.balance("tomas"), "20.00")
        assert_money(self, app.balance("noor"), "30.00")

    def test_a_reversal_racing_a_payment_cannot_overdraw(self):
        clock = GateClock()
        app = app_with(clock, noor="40.00", tomas=None, wren=None)
        payment_id = app.pay("noor", "tomas", "40.00")
        first, second = race(self, clock,
                             lambda: app.reverse(payment_id, "tomas"),
                             lambda: app.pay("tomas", "wren", "40.00"))
        self.assertEqual(sorted([first[0], second[0]]), ["insufficient_funds", "ok"])
        assert_money(self, app.balance("tomas"), "0.00")
        assert_audited(self, app, "noor", "tomas", "wren")


if __name__ == "__main__":
    unittest.main()
