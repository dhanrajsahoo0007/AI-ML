import unittest

from tests.support import action


class TestAndOr(unittest.TestCase):
    def test_and_needs_both_sides(self):
        rules = ['review: country == "AU" and channel == "online"']
        self.assertEqual(action(rules, country="AU", channel="online"), "review")
        self.assertEqual(action(rules, country="AU", channel="in_store"), "allow")

    def test_or_needs_either_side(self):
        rules = ['block: country == "ZZ" or issuer_country == "ZZ"']
        self.assertEqual(action(rules, issuer_country="ZZ"), "block")


if __name__ == "__main__":
    unittest.main()
