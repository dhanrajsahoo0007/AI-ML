import unittest
from decimal import Decimal

from screening.errors import RuleSyntaxError
from screening.loader import read_rules, read_transactions
from screening.models import Action


class TestReadRules(unittest.TestCase):
    def test_skips_blank_lines_and_comments(self):
        rules = read_rules(["# header", "", 'block: country == "ZZ"'])
        self.assertEqual([r.action for r in rules], [Action.BLOCK])
        self.assertEqual(rules[0].condition, 'country == "ZZ"')

    def test_rule_line_numbers_match_the_file(self):
        rules = read_rules(['block: country == "ZZ"', "", 'allow: channel == "online"'])
        self.assertEqual([r.line for r in rules], [1, 3])

    def test_unknown_action_reports_its_line(self):
        with self.assertRaises(RuleSyntaxError) as cm:
            read_rules(["# rules", 'deny: country == "ZZ"'])
        self.assertEqual(cm.exception.line, 2)


class TestReadTransactions(unittest.TestCase):
    def test_amount_is_decimal(self):
        row = dict(txn_id="t-1", merchant="Lantern Books", amount="58.90", currency="NZD", country="NZ",
                   issuer_country="NZ", channel="online", card_brand="tern", mcc="5942")
        [t] = read_transactions([row])
        self.assertEqual(t.amount, Decimal("58.90"))


if __name__ == "__main__":
    unittest.main()
