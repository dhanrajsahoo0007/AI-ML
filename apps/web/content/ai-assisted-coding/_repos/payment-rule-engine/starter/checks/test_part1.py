import unittest

from screening.errors import RuleSyntaxError
from checks.support import action, case, engine, txn


class TestEquality(unittest.TestCase):
    def test_matches_each_string_field(self):
        cases = dict(merchant="Pebble Post", currency="AUD", country="AU", issuer_country="BR",
                     channel="phone", card_brand="paloma", mcc="7995", txn_id="t-77")
        for field, value in cases.items():
            with case(field=field):
                self.assertEqual(action([f'block: {field} == "{value}"'], **{field: value}), "block")
                self.assertEqual(action([f'block: {field} == "{value}"']), "allow")

    def test_values_are_case_sensitive(self):
        self.assertEqual(action(['block: card_brand == "Kestrel"'], card_brand="kestrel"), "allow")

    def test_first_match_wins_among_three(self):
        rules = ['review: channel == "online"', 'block: channel == "online"', 'allow: channel == "online"']
        d = engine(*rules).screen(txn(channel="online"))
        self.assertEqual((d.action.value, d.rule_line), ("review", 1))

    def test_later_rule_decides_when_earlier_ones_miss(self):
        rules = ['block: country == "ZZ"', 'review: channel == "phone"', 'block: channel == "phone"']
        d = engine(*rules).screen(txn(channel="phone"))
        self.assertEqual((d.action.value, d.rule_line), ("review", 2))

    def test_no_match_allows_and_names_no_rule(self):
        d = engine('block: country == "ZZ"', 'review: channel == "phone"').screen(txn())
        self.assertEqual((d.action.value, d.rule_line), ("allow", None))

    def test_empty_rule_list_allows(self):
        self.assertEqual(engine().screen(txn()).action.value, "allow")

    def test_rule_line_counts_comments_and_blanks(self):
        d = engine("# risk rules", "", "  # indented comment", 'block: country == "ZZ"').screen(txn(country="ZZ"))
        self.assertEqual(d.rule_line, 4)

    def test_whitespace_around_tokens_does_not_matter(self):
        rules = ['block:country=="ZZ"', 'review:   channel   ==   "phone"   ']
        self.assertEqual(action(rules, country="ZZ"), "block")
        self.assertEqual(action(rules, channel="phone"), "review")

    def test_escaped_quote_inside_a_value(self):
        self.assertEqual(action(['review: merchant == "The \\"Best\\" Deli"'], merchant='The "Best" Deli'), "review")

    def test_colon_inside_a_value(self):
        self.assertEqual(action(['review: merchant == "Kiosk: Pier 3"'], merchant="Kiosk: Pier 3"), "review")

    def test_unknown_field_is_rejected_when_rules_load(self):
        with self.assertRaises(RuleSyntaxError) as cm:
            engine('block: county == "ZZ"')
        self.assertEqual(cm.exception.line, 1)


if __name__ == "__main__":
    unittest.main()
