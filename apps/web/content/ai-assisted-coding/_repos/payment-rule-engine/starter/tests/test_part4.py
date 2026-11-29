import unittest

from screening.errors import RuleSyntaxError
from tests.support import action, engine


class TestAmountsAndErrors(unittest.TestCase):
    def test_amount_threshold(self):
        rules = ["review: amount >= 5000"]
        self.assertEqual(action(rules, amount="7500.00"), "review")
        self.assertEqual(action(rules, amount="4999.99"), "allow")

    def test_not_equal_on_a_string_field(self):
        self.assertEqual(action(['review: country != issuer_country'], country="NZ", issuer_country="BR"), "review")

    def test_bad_rule_reports_its_line(self):
        with self.assertRaises(RuleSyntaxError) as cm:
            engine('block: country == "ZZ"', "review: amount >=")
        self.assertEqual(cm.exception.line, 2)


if __name__ == "__main__":
    unittest.main()
