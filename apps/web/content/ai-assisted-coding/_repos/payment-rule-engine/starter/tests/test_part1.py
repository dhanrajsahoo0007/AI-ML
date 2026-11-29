import unittest

from tests.support import action, engine, txn


class TestEquality(unittest.TestCase):
    def test_equality_on_a_string_field(self):
        self.assertEqual(action(['block: country == "ZZ"'], country="ZZ"), "block")

    def test_first_match_wins(self):
        rules = ['allow: merchant == "Copper Kettle Cafe"', 'block: channel == "online"']
        self.assertEqual(action(rules, merchant="Copper Kettle Cafe", channel="online"), "allow")

    def test_no_rules_means_allow(self):
        self.assertEqual(engine().screen(txn()).action.value, "allow")

    def test_no_match_means_allow(self):
        self.assertEqual(action(['block: country == "ZZ"'], country="NZ"), "allow")

    def test_decision_names_the_rule_line(self):
        d = engine('review: channel == "phone"', 'block: country == "ZZ"').screen(txn(country="ZZ"))
        self.assertEqual((d.action.value, d.rule_line), ("block", 2))


if __name__ == "__main__":
    unittest.main()
