import unittest

from kettle.decisions import Facts, decide


def facts(**changes) -> Facts:
    values = dict(order_id="K-1", delivered=True, minutes_late=0, never_arrived=False, dropoff_photo=False,
                  missing={}, wrong={}, refunds_30d=0, account_flagged=False)
    values.update(changes)
    return Facts(**values)


class TestPolicyRules(unittest.TestCase):
    def test_flagged_account_is_escalated(self):
        d = decide(facts(account_flagged=True, never_arrived=True))
        self.assertEqual((d.action, d.rule), ("escalate", "SP-1"))

    def test_never_arrived_with_a_photo_goes_to_an_agent(self):
        d = decide(facts(never_arrived=True, dropoff_photo=True))
        self.assertEqual((d.action, d.rule), ("escalate", "SP-4"))

    def test_very_late_order_is_refunded(self):
        d = decide(facts(minutes_late=50))
        self.assertEqual((d.action, d.rule), ("refund", "SP-7"))

    def test_order_on_time_is_closed(self):
        d = decide(facts(minutes_late=5))
        self.assertEqual((d.action, d.rule), ("close", "SP-9"))


if __name__ == "__main__":
    unittest.main()
