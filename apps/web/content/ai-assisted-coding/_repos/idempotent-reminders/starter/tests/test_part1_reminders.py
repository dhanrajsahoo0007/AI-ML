import unittest
from datetime import datetime, timedelta

from tests.support import UTC, Library


class TestReminders(unittest.TestCase):
    def setUp(self):
        self.lib = Library()
        self.lib.app.set_reminders("ravi", True)
        self.loan = self.lib.app.checkout("ravi", "kelp-1")
        self.due = datetime(2026, 6, 15, 14, 30, tzinfo=UTC)  # 20:00 on 15 June on Ravi's clock (+05:30)

    def test_due_soon_goes_24_hours_before(self):
        self.lib.at(self.due - timedelta(hours=24, minutes=1))
        self.assertEqual(self.lib.emails("due_soon"), [])
        self.lib.at(self.due - timedelta(hours=24))
        [email] = self.lib.emails("due_soon", self.loan.id)
        self.assertEqual(email.to, "ravi@example.com")

    def test_due_now_goes_at_the_due_moment(self):
        self.lib.at(self.due - timedelta(minutes=1))
        self.assertEqual(self.lib.emails("due_now"), [])
        self.lib.at(self.due)
        self.assertEqual(len(self.lib.emails("due_now", self.loan.id)), 1)

    def test_returned_item_gets_no_reminder(self):
        self.lib.clock.set(datetime(2026, 6, 10, 9, 0, tzinfo=UTC))
        self.lib.app.return_copy("kelp-1")
        self.lib.at(self.due + timedelta(hours=1))
        self.assertEqual(self.lib.emails("due_soon") + self.lib.emails("due_now"), [])


if __name__ == "__main__":
    unittest.main()
