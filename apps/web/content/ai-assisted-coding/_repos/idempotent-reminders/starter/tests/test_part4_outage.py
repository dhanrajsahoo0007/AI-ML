import unittest
from datetime import datetime, timedelta

from tests.support import UTC, Library


class TestOutage(unittest.TestCase):
    def test_short_outage_still_sends_the_due_soon_reminder(self):
        lib = Library()
        lib.app.set_reminders("ravi", True)
        loan = lib.app.checkout("ravi", "kelp-1")
        due = datetime(2026, 6, 15, 14, 30, tzinfo=UTC)
        lib.at(due - timedelta(hours=26))  # the worker's last run before the outage
        lib.clock.set(due - timedelta(hours=20))  # six hours later, across the due-soon moment
        lib.restart()
        lib.app.run_due()
        self.assertEqual(len(lib.emails("due_soon", loan.id)), 1)


if __name__ == "__main__":
    unittest.main()
