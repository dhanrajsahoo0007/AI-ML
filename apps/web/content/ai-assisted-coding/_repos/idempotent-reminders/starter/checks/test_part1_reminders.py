"""Part 1: a reminder 24 hours before the due moment and one at it, counted on the patron's own clock."""
import unittest
from datetime import timedelta

from checks.support import H24, MINUTE, T0, World, due_moment


class TestTiming(unittest.TestCase):
    def test_due_soon_goes_exactly_24_hours_before_the_due_moment(self):
        w = World()
        w.opt_in("kai")
        loan = w.checkout("kai", "tides-1")
        receipt, due = due_moment("+10:00", T0)
        self.assertEqual(loan.due, receipt)
        w.at(due - H24 - MINUTE)
        self.assertEqual(w.emails("due_soon"), [], "a reminder went out before its moment")
        w.at(due - H24)
        [email] = w.emails("due_soon", loan.id)
        self.assertEqual(email.to, "kai@example.net")

    def test_due_now_goes_at_the_due_moment(self):
        w = World()
        w.opt_in("kai")
        loan = w.checkout("kai", "tides-1")
        _, due = due_moment("+10:00", T0)
        w.at(due - MINUTE)
        self.assertEqual(w.emails("due_now"), [], "a reminder went out before its moment")
        w.at(due)
        self.assertEqual(len(w.emails("due_now", loan.id)), 1)
        self.assertEqual(len(w.emails("due_soon", loan.id)), 1)

    def test_every_zone_counts_from_the_patrons_own_clock(self):
        w = World()
        people = [("lena", "-07:00"), ("yara", "-10:00"), ("rua", "+13:00"), ("tash", "+05:45"), ("omar", "+05:30")]
        planned = []
        for (patron_id, tz), copy_id in zip(people, ["tides-1", "tides-2", "tides-3", "orchard-1", "orchard-2"]):
            w.opt_in(patron_id)
            receipt, due = due_moment(tz, T0)
            planned.append((due, patron_id, w.checkout(patron_id, copy_id), receipt))
        for due, patron_id, loan, receipt in sorted(planned, key=lambda row: row[0]):
            self.assertEqual(loan.due, receipt, f"{patron_id}: the receipt's due time")
            w.at(due - H24 - MINUTE)
            self.assertEqual(w.emails("due_soon", loan.id), [], f"{patron_id}: the reminder went out early")
            w.at(due - H24)
            missing = f"{patron_id}: no reminder 24 hours before 20:00 on their clock"
            self.assertEqual(len(w.emails("due_soon", loan.id)), 1, missing)


class TestDueDatesMove(unittest.TestCase):
    def setUp(self):
        self.w = World()
        self.w.opt_in("omar")
        self.loan = self.w.checkout("omar", "tides-1")
        _, self.due = due_moment("+05:30", T0)
        self.new_due = self.due + timedelta(days=14)

    def sent(self, kind):
        return len(self.w.emails(kind, self.loan.id))

    def test_returned_before_the_first_reminder_gets_nothing(self):
        self.w.at(self.due - timedelta(days=3))
        self.w.return_copy("tides-1")
        for moment in (self.due - H24, self.due, self.due + H24):
            self.w.at(moment)
        self.assertEqual([self.sent(k) for k in ("due_soon", "due_now", "overdue")], [0, 0, 0])

    def test_returned_between_the_reminders_gets_only_the_first(self):
        self.w.at(self.due - H24)
        self.w.at(self.due - timedelta(hours=3))
        self.w.return_copy("tides-1")
        self.w.at(self.due)
        self.w.at(self.due + H24)
        self.assertEqual([self.sent(k) for k in ("due_soon", "due_now", "overdue")], [1, 0, 0])

    def test_renewed_before_the_first_reminder(self):
        self.w.at(self.due - timedelta(days=2))
        self.assertEqual(self.w.renew(self.loan.id).due, self.loan.due + timedelta(days=14))
        for moment in (self.due - H24, self.due, self.due + H24):
            self.w.at(moment)
        self.assertEqual([self.sent(k) for k in ("due_soon", "due_now", "overdue")], [0, 0, 0],
                         "a notice for the old due date went out after the renewal")
        self.w.at(self.new_due - H24 - MINUTE)
        self.assertEqual(self.sent("due_soon"), 0)
        self.w.at(self.new_due - H24)
        self.assertEqual(self.sent("due_soon"), 1)
        self.w.at(self.new_due)
        self.assertEqual(self.sent("due_now"), 1)

    def test_renewed_after_the_first_reminder(self):
        self.w.at(self.due - H24)
        self.assertEqual(self.sent("due_soon"), 1)
        self.w.at(self.due - timedelta(hours=6))
        self.w.renew(self.loan.id)
        self.w.at(self.due)
        self.w.at(self.due + H24)
        self.assertEqual([self.sent("due_now"), self.sent("overdue")], [0, 0], "a notice for the old due date went out")
        self.w.at(self.new_due - H24)
        self.w.at(self.new_due)
        self.assertEqual(self.sent("due_soon"), 2, "the new due date gets its own due-soon reminder")
        self.assertEqual(self.sent("due_now"), 1)


class TestWhoGetsThem(unittest.TestCase):
    def test_a_patron_who_never_switched_reminders_on_gets_only_the_overdue_notice(self):
        w = World()
        loan = w.checkout("sol", "engines-1")
        _, due = due_moment("+00:00", T0)
        for moment in (due - H24, due, due + H24):
            w.at(moment)
        self.assertEqual(w.emails("due_soon") + w.emails("due_now"), [])
        self.assertEqual(len(w.emails("overdue", loan.id)), 1)

    def test_switching_reminders_off_stops_those_already_queued(self):
        w = World()
        w.opt_in("sol")
        loan = w.checkout("sol", "engines-1")
        _, due = due_moment("+00:00", T0)
        w.at(due - timedelta(days=2))
        w.opt_out("sol")
        for moment in (due - H24, due, due + H24):
            w.at(moment)
        self.assertEqual(w.emails("due_soon") + w.emails("due_now"), [])
        self.assertEqual(len(w.emails("overdue", loan.id)), 1)

    def test_switching_reminders_on_after_checkout_counts(self):
        w = World()
        loan = w.checkout("sol", "engines-1")
        _, due = due_moment("+00:00", T0)
        w.at(due - timedelta(days=2))
        w.opt_in("sol")
        w.at(due - H24)
        self.assertEqual(len(w.emails("due_soon", loan.id)), 1)

    def test_two_loans_due_together_get_a_reminder_each(self):
        w = World()
        w.opt_in("kai")
        first, second = w.checkout("kai", "tides-1"), w.checkout("kai", "orchard-1")
        _, due = due_moment("+10:00", T0)
        w.at(due - H24)
        self.assertEqual([len(w.emails("due_soon", x.id)) for x in (first, second)], [1, 1])

    def test_a_whole_loan_sends_each_notice_once(self):
        w = World()
        w.opt_in("tash")
        loan = w.checkout("tash", "bridges-1")
        _, due = due_moment("+05:45", T0)
        w.drive(due + timedelta(hours=26), step=timedelta(minutes=30))
        for kind in ("due_soon", "due_now", "overdue"):
            self.assertEqual(len(w.emails(kind, loan.id)), 1, kind)
            self.assertEqual(len(w.records(kind, loan.id)), 1, kind)


if __name__ == "__main__":
    unittest.main()
