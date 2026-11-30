import unittest
from datetime import timedelta

from tests.support import Library


class TestHoldOffers(unittest.TestCase):
    def setUp(self):
        self.lib = Library()
        self.lib.app.checkout("mia", "atlas-1")
        self.lib.clock.advance(hours=1)
        self.first = self.lib.app.place_hold("noa", "atlas")
        self.lib.clock.advance(hours=1)
        self.second = self.lib.app.place_hold("tui", "atlas")
        self.lib.clock.advance(hours=1)

    def test_returned_copy_goes_to_the_first_holder(self):
        self.lib.app.return_copy("atlas-1")
        self.lib.app.run_due()
        first = self.lib.app.hold(self.first.id)
        self.assertEqual((first.status, first.copy_id), ("offered", "atlas-1"))
        self.assertEqual(self.lib.app.hold(self.second.id).status, "waiting")
        [email] = self.lib.emails("hold_ready", self.first.id)
        self.assertEqual(email.to, "noa@example.com")

    def test_uncollected_offer_moves_to_the_next_holder(self):
        returned = self.lib.clock.now()
        self.lib.app.return_copy("atlas-1")
        self.lib.app.run_due()
        self.lib.at(returned + timedelta(hours=48))
        self.assertEqual(self.lib.app.hold(self.first.id).status, "expired")
        self.assertEqual(self.lib.app.hold(self.second.id).status, "offered")
        self.assertEqual(len(self.lib.emails("hold_ready", self.second.id)), 1)


if __name__ == "__main__":
    unittest.main()
