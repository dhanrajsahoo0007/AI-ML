import unittest
from datetime import datetime, timedelta

from larklib.errors import CirculationError
from tests.support import UTC, Library


class TestDesk(unittest.TestCase):
    def test_loan_is_due_at_20_on_the_patrons_clock_two_weeks_on(self):
        lib = Library()
        loan = lib.app.checkout("noa", "kelp-1")  # 02:00 on 1 June for Noa (-07:00)
        self.assertEqual(loan.due, datetime(2026, 6, 15, 20, 0))

    def test_blocked_card_cannot_borrow(self):
        with self.assertRaises(CirculationError):
            Library().app.checkout("bea", "kelp-1")

    def test_renewal_adds_two_weeks_and_stops_at_two(self):
        lib = Library()
        loan = lib.app.checkout("mia", "kelp-1")
        self.assertEqual(lib.app.renew(loan.id).due, datetime(2026, 6, 29, 20, 0))
        self.assertEqual(lib.app.renew(loan.id).due, datetime(2026, 7, 13, 20, 0))
        with self.assertRaises(CirculationError):
            lib.app.renew(loan.id)

    def test_renewal_refused_while_someone_waits(self):
        lib = Library()
        loan = lib.app.checkout("mia", "atlas-1")
        lib.app.place_hold("noa", "atlas")
        with self.assertRaises(CirculationError):
            lib.app.renew(loan.id)

    def test_hold_refused_while_a_copy_is_on_the_shelf(self):
        with self.assertRaises(CirculationError):
            Library().app.place_hold("mia", "kelp")

    def test_holds_queue_in_the_order_placed(self):
        lib = Library()
        lib.app.checkout("mia", "atlas-1")
        first = lib.app.place_hold("tui", "atlas")
        lib.clock.advance(minutes=5)
        second = lib.app.place_hold("ravi", "atlas")
        self.assertEqual([h.id for h in lib.app.store.holds_for("atlas")], [first.id, second.id])


class TestOverdueNotice(unittest.TestCase):
    def test_goes_a_day_after_the_due_moment(self):
        lib = Library()
        loan = lib.app.checkout("mia", "kelp-1")
        due = datetime(2026, 6, 15, 20, 0, tzinfo=UTC)
        lib.at(due + timedelta(hours=24) - timedelta(minutes=1))
        self.assertEqual(lib.emails("overdue"), [])
        lib.at(due + timedelta(hours=24))
        [email] = lib.emails("overdue", loan.id)
        self.assertEqual(email.to, "mia@example.com")

    def test_not_sent_when_the_copy_came_back(self):
        lib = Library()
        lib.app.checkout("mia", "kelp-1")
        lib.clock.set(datetime(2026, 6, 15, 12, 0, tzinfo=UTC))
        lib.app.return_copy("kelp-1")
        lib.at(datetime(2026, 6, 17, 0, 0, tzinfo=UTC))
        self.assertEqual(lib.emails("overdue"), [])

    def test_waits_a_full_day_on_the_patrons_clock(self):
        # Noa lives at -07:00. Her receipt says 20:00 on 15 June, which is 03:00 UTC on 16 June.
        lib = Library()
        loan = lib.app.checkout("noa", "kelp-1")
        due = datetime(2026, 6, 16, 3, 0, tzinfo=UTC)
        lib.at(due + timedelta(hours=23, minutes=59))
        self.assertEqual(lib.emails("overdue"), [], "the overdue notice went out before the loan was a day overdue")
        lib.at(due + timedelta(hours=24))
        self.assertEqual(len(lib.emails("overdue", loan.id)), 1)

    def test_provider_timeout_is_retried(self):
        lib = Library()
        loan = lib.app.checkout("mia", "kelp-1")
        lib.provider.timeout_next(1, accepted=False)
        lib.at(datetime(2026, 6, 16, 20, 0, tzinfo=UTC))
        lib.at(datetime(2026, 6, 16, 20, 30, tzinfo=UTC))
        self.assertEqual(len(lib.emails("overdue", loan.id)), 1)


if __name__ == "__main__":
    unittest.main()
