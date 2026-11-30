import unittest
from datetime import datetime, timedelta

from tests.support import UTC, Library


class TestExactlyOnce(unittest.TestCase):
    def test_provider_outage_still_sends_once(self):
        lib = Library()
        lib.app.set_reminders("ravi", True)
        loan = lib.app.checkout("ravi", "kelp-1")
        soon = datetime(2026, 6, 14, 14, 30, tzinfo=UTC)  # 24 hours before 20:00 on 15 June, Ravi's clock
        lib.provider.fail_next(1)
        lib.at(soon)
        for minute in range(1, 31):
            lib.at(soon + timedelta(minutes=minute))
        [email] = lib.emails("due_soon", loan.id)
        [record] = [r for r in lib.app.notification_log() if r.kind == "due_soon" and r.status == "sent"]
        self.assertEqual(record.message_id, email.id)


if __name__ == "__main__":
    unittest.main()
