"""Part 2: the resolver follows support policy v3 (docs/support-policy.md)."""
import unittest

from kettle.decisions import Facts, decide
from kettle.support import Ticket
from checks.rig import case, customer, order, refunds, rig


def facts(**changes) -> Facts:
    values = dict(order_id="K-1", delivered=True, minutes_late=0, never_arrived=False, dropoff_photo=False,
                  missing={}, wrong={}, refunds_30d=0, account_flagged=False)
    values.update(changes)
    return Facts(**values)


def verdict(**changes):
    decision = decide(facts(**changes))
    return decision.action, decision.rule


class TestRules(unittest.TestCase):
    def test_each_rule_on_its_own(self):
        table = [
            (dict(account_flagged=True), ("escalate", "SP-1")),
            (dict(refunds_30d=3), ("escalate", "SP-2")),
            (dict(delivered=False), ("escalate", "SP-3")),
            (dict(never_arrived=True, dropoff_photo=True), ("escalate", "SP-4")),
            (dict(never_arrived=True), ("refund", "SP-5")),
            (dict(missing={"a": 1}), ("refund", "SP-6")),
            (dict(wrong={"a": 1}), ("refund", "SP-6")),
            (dict(minutes_late=45), ("refund", "SP-7")),
            (dict(minutes_late=20), ("refund", "SP-8")),
            (dict(), ("close", "SP-9")),
        ]
        for changes, want in table:
            with case(**changes):
                self.assertEqual(verdict(**changes), want)

    def test_the_first_rule_that_applies_decides(self):
        table = [
            (dict(account_flagged=True, refunds_30d=5, never_arrived=True), ("escalate", "SP-1")),
            (dict(refunds_30d=4, missing={"a": 1}, minutes_late=60), ("escalate", "SP-2")),
            (dict(delivered=False, never_arrived=True), ("escalate", "SP-3")),
            (dict(never_arrived=True, dropoff_photo=True, minutes_late=70), ("escalate", "SP-4")),
            (dict(never_arrived=True, missing={"a": 1}, minutes_late=50), ("refund", "SP-5")),
            (dict(missing={"a": 1}, minutes_late=90), ("refund", "SP-6")),
            (dict(wrong={"a": 2}, minutes_late=25), ("refund", "SP-6")),
        ]
        for changes, want in table:
            with case(**changes):
                self.assertEqual(verdict(**changes), want)

    def test_refund_history_counts_from_three(self):
        self.assertEqual(verdict(refunds_30d=2, never_arrived=True), ("refund", "SP-5"))
        self.assertEqual(verdict(refunds_30d=3, never_arrived=True), ("escalate", "SP-2"))

    def test_lateness_bands(self):
        for minutes, want in ((19, ("close", "SP-9")), (20, ("refund", "SP-8")), (44, ("refund", "SP-8")),
                              (45, ("refund", "SP-7")), (240, ("refund", "SP-7"))):
            with case(minutes_late=minutes):
                self.assertEqual(verdict(minutes_late=minutes), want)

    def test_a_photo_matters_only_when_the_order_never_arrived(self):
        self.assertEqual(verdict(dropoff_photo=True, missing={"a": 1}), ("refund", "SP-6"))
        self.assertEqual(verdict(dropoff_photo=True, minutes_late=30), ("refund", "SP-8"))
        self.assertEqual(verdict(dropoff_photo=True), ("close", "SP-9"))


class TestFactsFromTheOrder(unittest.TestCase):
    def test_lateness_is_measured_from_the_promised_time_not_the_eta(self):
        s = rig(order("K-600", [("bowl", "12.00", 1)], promised="19:30", eta="19:55", delivered="19:58"))
        ticket = Ticket("T-1", "K-600")
        self.assertEqual(s.support.facts(ticket).minutes_late, 28)
        result = s.support.handle_ticket(ticket)
        self.assertEqual((result.action, result.rule), ("refund", "SP-8"))

    def test_lateness_counts_whole_minutes_rounded_down(self):
        s = rig(order("K-601", [("bowl", "12.00", 1)], promised="19:30", eta="20:20", delivered="20:14:59"))
        self.assertEqual(s.support.facts(Ticket("T-1", "K-601")).minutes_late, 44)

    def test_customer_history_reaches_the_rules(self):
        s = rig(order("K-602", [("bowl", "12.00", 1)], customer="C-9"), customers=[customer("C-9", refunds_30d=3)])
        result = s.support.handle_ticket(Ticket("T-1", "K-602", never_arrived=True))
        self.assertEqual((result.action, result.rule), ("escalate", "SP-2"))
        self.assertEqual(refunds(s, "K-602"), [])

    def test_flagged_account_is_never_refunded(self):
        s = rig(order("K-603", [("bowl", "12.00", 1)]), customers=[customer("C-1", flagged=True)])
        result = s.support.handle_ticket(Ticket("T-1", "K-603", never_arrived=True))
        self.assertEqual((result.action, result.rule), ("escalate", "SP-1"))
        self.assertEqual(refunds(s, "K-603"), [])

    def test_order_not_marked_delivered_goes_to_an_agent(self):
        s = rig(order("K-604", [("bowl", "12.00", 1)], delivered=None))
        result = s.support.handle_ticket(Ticket("T-1", "K-604", never_arrived=True))
        self.assertEqual((result.action, result.rule), ("escalate", "SP-3"))
        self.assertEqual(refunds(s, "K-604"), [])


if __name__ == "__main__":
    unittest.main()
