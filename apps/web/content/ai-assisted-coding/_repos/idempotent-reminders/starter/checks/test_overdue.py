"""The overdue notice is live, and two things about it are wrong today."""
import unittest
from datetime import timedelta

from checks.support import H24, MINUTE, T0, World, due_moment


class TestPatronsClock(unittest.TestCase):
    """The due moment is 20:00 on the patron's clock, so the notice comes a full day after that moment."""

    def check(self, patron_id: str, tz: str):
        w = World()
        loan = w.checkout(patron_id, "tides-1")
        _, due = due_moment(tz, T0)
        w.at(due + H24 - MINUTE)
        early = f"{patron_id} ({tz}) got the overdue notice before the loan was a day overdue"
        self.assertEqual(w.emails("overdue"), [], early)
        w.at(due + H24)
        missing = f"{patron_id} ({tz}) got no overdue notice a day after the due moment"
        self.assertEqual(len(w.emails("overdue", loan.id)), 1, missing)

    def test_a_patron_behind_utc(self):
        self.check("lena", "-07:00")

    def test_a_patron_ahead_of_utc(self):
        self.check("rua", "+13:00")


class TestProviderTimeout(unittest.TestCase):
    def test_a_timeout_after_the_provider_sent_it_is_still_one_notice(self):
        w = World()
        loan = w.checkout("sol", "engines-1")
        _, due = due_moment("+00:00", T0)
        w.at(due + H24 - MINUTE)
        w.provider.timeout_next(1, accepted=True)
        w.clock.set(due + H24)
        w.drive(due + H24 + timedelta(hours=1))
        self.assertEqual(len(w.emails("overdue", loan.id)), 1, "the patron got the overdue notice more than once")
        self.assertEqual(len(w.records("overdue", loan.id)), 1)


if __name__ == "__main__":
    unittest.main()
