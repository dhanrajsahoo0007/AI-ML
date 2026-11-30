"""The desk and the overdue notice worked before this round. They must still work after it."""
import unittest
from datetime import datetime, timedelta

from larklib.errors import CirculationError
from checks.support import H24, MINUTE, T0, UTC, World, due_moment


class TestDesk(unittest.TestCase):
    def test_due_is_20_on_the_patrons_clock_14_days_after_their_local_date(self):
        w = World(start=datetime(2026, 5, 4, 13, 30, tzinfo=UTC))
        self.assertEqual(w.checkout("rua", "tides-1").due, datetime(2026, 5, 19, 20, 0))  # 02:30 on 5 May for Rua
        self.assertEqual(w.checkout("lena", "tides-2").due, datetime(2026, 5, 18, 20, 0))  # 06:30 on 4 May for Lena

    def test_a_blocked_card_cannot_borrow(self):
        with self.assertRaises(CirculationError):
            World().checkout("vik", "tides-1")

    def test_a_copy_on_loan_cannot_be_borrowed_again(self):
        w = World()
        w.checkout("kai", "engines-1")
        with self.assertRaises(CirculationError):
            w.checkout("lena", "engines-1")

    def test_returning_a_copy_that_is_not_out_is_refused(self):
        with self.assertRaises(CirculationError):
            World().return_copy("engines-1")

    def test_renewal_adds_14_days_and_stops_at_two(self):
        w = World()
        loan = w.checkout("sol", "engines-1")
        self.assertEqual(w.renew(loan.id).due, datetime(2026, 6, 1, 20, 0))
        self.assertEqual(w.renew(loan.id).due, datetime(2026, 6, 15, 20, 0))
        with self.assertRaises(CirculationError):
            w.renew(loan.id)
        self.assertEqual(w.loan(loan.id).renewals, 2)

    def test_renewal_is_refused_while_someone_waits(self):
        w = World()
        loan = w.checkout("sol", "engines-1")
        w.place_hold("kai", "engines")
        with self.assertRaises(CirculationError):
            w.renew(loan.id)

    def test_a_hold_is_refused_while_a_copy_is_on_the_shelf(self):
        w = World()
        w.checkout("sol", "orchard-1")
        with self.assertRaises(CirculationError):
            w.place_hold("kai", "orchard")

    def test_a_second_hold_on_the_same_title_is_refused(self):
        w = World()
        w.checkout("sol", "engines-1")
        w.place_hold("kai", "engines")
        with self.assertRaises(CirculationError):
            w.place_hold("kai", "engines")

    def test_open_loans_are_listed_per_patron(self):
        w = World()
        w.checkout("kai", "tides-1")
        kept = w.checkout("kai", "orchard-1")
        w.return_copy("tides-1")
        self.assertEqual([x.id for x in w.loans("kai")], [kept.id])
        self.assertIsNotNone(w.loan(kept.id))


class TestOverdueNoticeStillWorks(unittest.TestCase):
    def test_it_goes_out_a_day_after_the_due_moment(self):
        w = World()
        loan = w.checkout("sol", "engines-1")
        _, due = due_moment("+00:00", T0)
        w.at(due + H24 - MINUTE)
        self.assertEqual(w.emails("overdue"), [])
        w.at(due + H24)
        [email] = w.emails("overdue", loan.id)
        self.assertEqual(email.to, "sol@example.net")
        self.assertEqual(len(w.records("overdue", loan.id)), 1)

    def test_it_is_not_sent_once_the_copy_is_back(self):
        w = World()
        w.checkout("sol", "engines-1")
        _, due = due_moment("+00:00", T0)
        w.at(due + timedelta(hours=6))
        w.return_copy("engines-1")
        w.at(due + H24)
        self.assertEqual(w.emails("overdue"), [])

    def test_it_moves_with_a_renewal(self):
        w = World()
        loan = w.checkout("sol", "engines-1")
        _, due = due_moment("+00:00", T0)
        w.at(due - timedelta(hours=2))
        w.renew(loan.id)
        w.at(due + H24)
        self.assertEqual(w.emails("overdue"), [], "an overdue notice went out for a loan that was renewed")
        w.at(due + timedelta(days=14) + H24)
        self.assertEqual(len(w.emails("overdue", loan.id)), 1)


if __name__ == "__main__":
    unittest.main()
