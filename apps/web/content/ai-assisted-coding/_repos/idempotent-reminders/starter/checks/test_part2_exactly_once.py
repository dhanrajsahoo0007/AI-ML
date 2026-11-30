"""Part 2: every notice reaches the patron once and is logged once, whatever fails on the way."""
import unittest
from datetime import timedelta

from larklib.errors import WorkerCrash
from checks.support import H24, MINUTE, T0, World, assert_once, due_moment, field, queue_for


def kais_due_soon_with(fault):
    """Kai's due-soon reminder, with `fault` switched on one minute before it is due. Then an hour of runs."""
    w = World()
    w.opt_in("kai")
    loan = w.checkout("kai", "tides-1")
    _, due = due_moment("+10:00", T0)
    w.at(due - H24 - MINUTE)
    fault(w)
    w.clock.set(due - H24)
    w.drive(due - H24 + timedelta(hours=1))
    return w, loan


class TestFaultsAroundTheSend(unittest.TestCase):
    def test_the_worker_dies_after_the_provider_accepted(self):
        w, loan = kais_due_soon_with(lambda w: w.provider.crash_after_accept(1))
        assert_once(self, w, "due_soon", loan.id)

    def test_the_provider_times_out_after_sending(self):
        w, loan = kais_due_soon_with(lambda w: w.provider.timeout_next(1, accepted=True))
        assert_once(self, w, "due_soon", loan.id)

    def test_the_provider_times_out_before_sending(self):
        w, loan = kais_due_soon_with(lambda w: w.provider.timeout_next(1, accepted=False))
        assert_once(self, w, "due_soon", loan.id)

    def test_the_provider_is_unavailable_twice(self):
        w, loan = kais_due_soon_with(lambda w: w.provider.fail_next(2))
        assert_once(self, w, "due_soon", loan.id)

    def test_an_outage_then_a_timeout_after_sending(self):
        def two_faults(w):
            w.provider.fail_next(1)
            w.provider.timeout_next(1, accepted=True)

        w, loan = kais_due_soon_with(two_faults)
        assert_once(self, w, "due_soon", loan.id)

    def test_the_worker_dies_after_recording_and_before_the_ack(self):
        w, loan = kais_due_soon_with(lambda w: w.app.queue.crash_before_ack(1))
        assert_once(self, w, "due_soon", loan.id)


class TestHandingWorkToTheQueue(unittest.TestCase):
    def test_the_process_dies_while_enqueueing(self):
        w = World()
        w.opt_in("kai")
        w.app.queue.crash_on_enqueue(1)
        try:
            w.checkout("kai", "tides-1")
        except WorkerCrash:
            w.recover()
        _, due = due_moment("+10:00", T0)
        for moment in (T0, due - H24, due, due + H24):
            w.settle_at(moment)
        loans = w.loans("kai")
        if not loans:  # the checkout was undone as a whole: then nothing may go out
            self.assertEqual(w.provider.sent, [])
            return
        [loan] = loans
        for kind in ("due_soon", "due_now", "overdue"):
            assert_once(self, w, kind, loan.id)


class TestCallbacks(unittest.TestCase):
    def test_duplicate_callbacks_leave_one_record(self):
        w = World()
        w.opt_in("kai")
        loan = w.checkout("kai", "tides-1")
        w.provider.duplicate_callbacks = True
        _, due = due_moment("+10:00", T0)
        w.at(due - H24)
        w.flush_callbacks()
        w.at(due - H24 + MINUTE)
        w.flush_callbacks()
        assert_once(self, w, "due_soon", loan.id)
        self.assertEqual(field(w.records("due_soon", loan.id)[0], "status"), "delivered")

    def test_a_bounce_is_recorded_and_not_resent(self):
        w = World()
        w.opt_in("kai")
        loan = w.checkout("kai", "tides-1")
        w.provider.bounce("kai@example.net")
        _, due = due_moment("+10:00", T0)
        w.at(due - H24)
        w.flush_callbacks()
        w.drive(due - H24 + timedelta(minutes=30))
        assert_once(self, w, "due_soon", loan.id)
        self.assertEqual(field(w.records("due_soon", loan.id)[0], "status"), "bounced")

    def test_a_callback_that_lands_before_the_send_was_recorded(self):
        w = World()
        w.opt_in("kai")
        loan = w.checkout("kai", "tides-1")
        _, due = due_moment("+10:00", T0)
        w.at(due - H24 - MINUTE)
        w.provider.crash_after_accept(1)
        w.clock.set(due - H24)
        with self.assertRaises(WorkerCrash):
            w.run()
        w.recover()
        w.flush_callbacks()
        w.drive(due - H24 + timedelta(minutes=30))
        assert_once(self, w, "due_soon", loan.id)


class TestOtherNotices(unittest.TestCase):
    def test_a_hold_notice_survives_a_crash_after_the_provider_accepted(self):
        w = World()
        [hold] = queue_for(w, "engines", ["engines-1"], ["kai"])
        w.return_copy("engines-1")
        w.provider.crash_after_accept(1)
        w.drive(w.clock.now() + timedelta(hours=1))
        assert_once(self, w, "hold_ready", hold)

    def test_the_overdue_notice_survives_a_crash_after_the_provider_accepted(self):
        w = World()
        loan = w.checkout("sol", "engines-1")
        _, due = due_moment("+00:00", T0)
        w.at(due + H24 - MINUTE)
        w.provider.crash_after_accept(1)
        w.clock.set(due + H24)
        w.drive(due + H24 + timedelta(hours=1))
        assert_once(self, w, "overdue", loan.id)

    def test_restarting_after_everything_went_out_sends_nothing_more(self):
        w = World()
        w.opt_in("kai")
        loan = w.checkout("kai", "tides-1")
        _, due = due_moment("+10:00", T0)
        w.at(due - H24)
        w.at(due)
        for _ in range(3):
            w.restart()
            w.run()
        w.drive(due + timedelta(minutes=30))
        assert_once(self, w, "due_soon", loan.id)
        assert_once(self, w, "due_now", loan.id)


if __name__ == "__main__":
    unittest.main()
