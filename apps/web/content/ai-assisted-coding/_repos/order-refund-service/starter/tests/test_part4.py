import unittest

from kettle.net import ProcessCrash
from kettle.support import Ticket
from tests.helpers import system, trace


class TestResume(unittest.TestCase):
    def test_crash_after_payments_made_the_refund_is_finished_by_resume(self):
        s = system()
        s.network.inject("payments", "crash_after", method="POST", path="/refunds")
        with self.assertRaises(ProcessCrash):
            s.support.handle_ticket(Ticket("SUP-20", "K-10482", never_arrived=True))
        s.restart_support()
        s.support.resume()
        self.assertEqual(len(s.payments.refunds_for("K-10482")), 1, trace(s))
        self.assertEqual(s.support.refund_status("SUP-20"), "succeeded", trace(s))


if __name__ == "__main__":
    unittest.main()
