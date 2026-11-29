import unittest

from tests.support import action


class TestParentheses(unittest.TestCase):
    def test_parentheses_group(self):
        rules = ['review: (card_brand == "kestrel" or card_brand == "paloma") and channel == "phone"']
        self.assertEqual(action(rules, card_brand="paloma", channel="phone"), "review")
        self.assertEqual(action(rules, card_brand="tern", channel="phone"), "allow")


if __name__ == "__main__":
    unittest.main()
