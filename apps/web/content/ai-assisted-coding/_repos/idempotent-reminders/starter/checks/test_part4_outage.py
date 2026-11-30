"""Part 4: after downtime the worker sends what is still true, and skips what is not."""
import unittest
from datetime import timedelta

from checks.support import H24, OFFER, T0, World, assert_once, due_moment, queue_for

BACK = timedelta(minutes=5)  # after a restart the worker runs every minute for five minutes


class TestRemindersAfterAnOutage(unittest.TestCase):
    def setUp(self):
        self.w = World()
        self.w.opt_in("kai")
        self.loan = self.w.checkout("kai", "tides-1")
        _, self.due = due_moment("+10:00", T0)

    def outage(self, last_run, back_at, during=None):
        """The worker last ran at `last_run`. The desk keeps working (`during`); the worker is back at `back_at`."""
        self.w.at(last_run)
        if during is not None:
            self.w.clock.set(during[0])
            during[1]()
        self.w.clock.set(back_at)
        self.w.recover()
        self.w.drive(back_at + BACK)

    def sent(self):
        return [len(self.w.emails(k, self.loan.id)) for k in ("due_soon", "due_now", "overdue")]

    def test_back_before_the_due_moment_sends_the_missed_due_soon(self):
        self.outage(self.due - timedelta(hours=26), self.due - timedelta(hours=20))
        self.assertEqual(self.sent(), [1, 0, 0])
        self.w.at(self.due)
        self.assertEqual(self.sent(), [1, 1, 0])

    def test_back_after_the_due_moment_skips_due_soon(self):
        self.outage(self.due - timedelta(hours=26), self.due + timedelta(hours=2))
        self.assertEqual(self.sent(), [0, 1, 0], "a due-soon reminder went out for a book that was already due")

    def test_due_now_still_goes_just_under_12_hours_late(self):
        self.outage(self.due - timedelta(hours=26), self.due + timedelta(hours=11, minutes=59))
        self.assertEqual(self.sent(), [0, 1, 0])

    def test_due_now_is_skipped_12_hours_late(self):
        self.outage(self.due - timedelta(hours=26), self.due + timedelta(hours=12))
        self.assertEqual(self.sent(), [0, 0, 0])

    def test_a_long_outage_sends_only_the_overdue_notice(self):
        self.outage(self.due - timedelta(hours=26), self.due + timedelta(hours=30))
        self.assertEqual(self.sent(), [0, 0, 1])

    def test_returned_during_the_outage_gets_nothing(self):
        give_back = (self.due - timedelta(hours=5), lambda: self.w.return_copy("tides-1"))
        self.outage(self.due - timedelta(hours=26), self.due + timedelta(hours=1), during=give_back)
        self.assertEqual(self.sent(), [0, 0, 0])

    def test_renewed_during_the_outage_gets_only_the_new_reminders(self):
        renew = (self.due - timedelta(hours=3), lambda: self.w.renew(self.loan.id))
        self.outage(self.due - timedelta(hours=26), self.due + timedelta(hours=1), during=renew)
        self.assertEqual(self.sent(), [0, 0, 0])
        new_due = self.due + timedelta(days=14)
        self.w.at(new_due - H24)
        self.w.at(new_due)
        self.assertEqual(self.sent(), [1, 1, 0])

    def test_catching_up_twice_sends_nothing_twice(self):
        self.outage(self.due - timedelta(hours=26), self.due + timedelta(hours=2))
        for _ in range(2):
            self.w.restart()
            self.w.run()
        self.assertEqual(self.sent(), [0, 1, 0])

    def test_a_crash_during_the_catch_up(self):
        self.w.at(self.due - timedelta(hours=26))
        self.w.clock.set(self.due - timedelta(hours=20))
        self.w.provider.crash_after_accept(1)
        self.w.recover()
        self.w.drive(self.due - timedelta(hours=19))
        assert_once(self, self.w, "due_soon", self.loan.id)


class TestHoldOffersAfterAnOutage(unittest.TestCase):
    def test_an_offer_that_ran_out_during_the_outage_goes_to_the_next_holder(self):
        w = World()
        kai, lena = queue_for(w, "engines", ["engines-1"], ["kai", "lena"])
        w.run()  # the worker's last run before the outage
        returned = w.clock.now() + timedelta(minutes=5)
        w.clock.set(returned)
        w.return_copy("engines-1")  # the desk still works while the worker is down
        back = returned + timedelta(hours=72)
        w.clock.set(back)
        w.recover()
        w.drive(back + BACK)
        self.assertEqual(w.emails("hold_ready", kai), [], "Kai was told about an offer that had already run out")
        self.assertEqual(w.hold(kai).status, "expired")
        self.assertEqual(w.hold(lena).status, "offered")
        self.assertGreaterEqual(w.hold(lena).expires_at, back + OFFER - BACK)
        assert_once(self, w, "hold_ready", lena)


if __name__ == "__main__":
    unittest.main()
