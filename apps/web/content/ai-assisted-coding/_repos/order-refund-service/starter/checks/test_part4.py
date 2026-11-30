"""Part 4: explicit states; a crash or a timeout at any step is finished by resume() without paying twice."""
import unittest
from decimal import Decimal

from kettle.net import ProcessCrash
from kettle.support import Ticket
from checks.rig import order, refunded, refunds, rig, trace

DAY_S = 24 * 60 * 60
GONE = Ticket("T-1", "K-800", never_arrived=True)    # SP-5: refund in full, 27.00
MISSING = Ticket("T-2", "K-801", missing={"gyoza": 1})   # SP-6: refund one item, 6.00 of the 27.00 paid


def two_orders():
    return rig(order("K-800", [("ramen", "14.00", 1), ("gyoza", "6.00", 1)]),
               order("K-801", [("ramen", "14.00", 1), ("gyoza", "6.00", 1)]))


class TestRetries(unittest.TestCase):
    def test_lost_answer_on_a_partial_refund_pays_once(self):
        # A second full refund is stopped by the cap. A second partial refund fits under it: only the key stops it.
        s = two_orders()
        s.network.inject("payments", "timeout_after", method="POST", path="/refunds")
        result = s.support.handle_ticket(MISSING)
        self.assertEqual(len(refunds(s, "K-801")), 1, trace(s))
        self.assertEqual((result.action, result.amount), ("refund", Decimal("6.00")), trace(s))
        self.assertEqual(result.refund_id, refunds(s, "K-801")[0]["refund_id"])


class TestCrashes(unittest.TestCase):
    def crash(self, s, ticket, fault):
        s.network.inject("payments", fault, method="POST", path="/refunds")
        with self.assertRaises(ProcessCrash, msg="ProcessCrash must reach the caller: a dead process handles nothing"):
            s.support.handle_ticket(ticket)
        s.restart_support()

    def assert_paid_once(self, s, ticket, amount):
        self.assertEqual(len(refunds(s, ticket.order_id)), 1, trace(s))
        self.assertEqual(refunded(s, ticket.order_id), Decimal(amount))
        self.assertEqual(s.support.refund_status(ticket.ticket_id), "succeeded", trace(s))

    def test_crash_after_payments_made_the_refund(self):
        s = two_orders()
        self.crash(s, GONE, "crash_after")
        s.support.resume()
        self.assert_paid_once(s, GONE, "27.00")

    def test_crash_before_the_request_left(self):
        s = two_orders()
        self.crash(s, GONE, "crash_before")
        s.support.resume()
        self.assert_paid_once(s, GONE, "27.00")

    def test_ticket_sent_again_after_a_crash(self):
        s = two_orders()
        self.crash(s, GONE, "crash_after")
        result = s.support.handle_ticket(GONE)
        self.assert_paid_once(s, GONE, "27.00")
        self.assertEqual((result.action, result.refund_id), ("refund", refunds(s, "K-800")[0]["refund_id"]))

    def test_resume_a_day_later(self):
        s = two_orders()
        self.crash(s, MISSING, "crash_after")
        s.clock.advance(DAY_S + 3600)   # the worker stayed down; payments has forgotten the key
        s.support.resume()
        self.assert_paid_once(s, MISSING, "6.00")

    def test_ticket_sent_again_a_day_after_a_crash(self):
        s = two_orders()
        self.crash(s, MISSING, "crash_after")
        s.clock.advance(DAY_S + 3600)
        s.support.handle_ticket(MISSING)
        self.assert_paid_once(s, MISSING, "6.00")

    def test_resume_twice_changes_nothing(self):
        s = two_orders()
        self.crash(s, GONE, "crash_after")
        s.support.resume()
        s.restart_support()
        s.support.resume()
        self.assert_paid_once(s, GONE, "27.00")

    def test_resume_leaves_finished_refunds_alone(self):
        s = two_orders()
        s.support.handle_ticket(GONE)
        s.restart_support()
        s.support.resume()
        self.assert_paid_once(s, GONE, "27.00")


class TestUnknownOutcome(unittest.TestCase):
    def go_dark(self, s, first_fault="timeout_after", then="timeout_before"):
        """The first refund call reaches payments; after that its refund endpoints stop answering."""
        s.network.inject("payments", first_fault, method="POST", path="/refunds")
        s.network.inject("payments", then, path="/refunds", times=50)

    def assert_escalated_unknown(self, s, result):
        self.assertEqual((result.action, result.reason), ("escalate", "refund_unknown"), trace(s))
        self.assertEqual(s.support.refund_status("T-1"), "unknown", trace(s))
        self.assertLessEqual(len(refunds(s, "K-800")), 1, trace(s))

    def test_unknown_after_the_retries_is_escalated_not_closed(self):
        s = two_orders()
        self.go_dark(s)
        self.assert_escalated_unknown(s, s.support.handle_ticket(GONE))

    def test_resume_settles_an_unknown_refund_without_paying_twice(self):
        s = two_orders()
        self.go_dark(s)
        s.support.handle_ticket(GONE)
        s.network.clear_faults()
        s.support.resume()
        self.assertEqual(len(refunds(s, "K-800")), 1, trace(s))
        self.assertEqual(s.support.refund_status("T-1"), "succeeded", trace(s))
        result = s.support.handle_ticket(GONE)
        self.assertEqual((result.action, result.refund_id), ("refund", refunds(s, "K-800")[0]["refund_id"]))

    def test_unknown_that_never_reached_payments_is_paid_by_resume(self):
        s = two_orders()
        s.network.inject("payments", "timeout_before", path="/refunds", times=50)
        self.assert_escalated_unknown(s, s.support.handle_ticket(GONE))
        self.assertEqual(refunds(s, "K-800"), [])
        s.network.clear_faults()
        s.support.resume()
        self.assertEqual(len(refunds(s, "K-800")), 1, trace(s))
        self.assertEqual(s.support.refund_status("T-1"), "succeeded", trace(s))

    def test_server_error_after_the_refund_was_made_is_not_a_failure(self):
        s = two_orders()
        s.network.inject("payments", "error_after", method="POST", path="/refunds")
        result = s.support.handle_ticket(GONE)
        self.assertEqual(len(refunds(s, "K-800")), 1, trace(s))
        self.assertEqual((result.action, result.refund_id), ("refund", refunds(s, "K-800")[0]["refund_id"]), trace(s))

    def test_server_errors_until_the_end_are_escalated_then_settled(self):
        s = two_orders()
        self.go_dark(s, first_fault="error_after", then="unavailable")
        self.assert_escalated_unknown(s, s.support.handle_ticket(GONE))
        s.network.clear_faults()
        s.support.resume()
        self.assertEqual(len(refunds(s, "K-800")), 1, trace(s))
        self.assertEqual(s.support.refund_status("T-1"), "succeeded", trace(s))


if __name__ == "__main__":
    unittest.main()
