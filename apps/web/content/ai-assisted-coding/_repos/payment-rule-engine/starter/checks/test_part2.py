import unittest

from screening.errors import RuleSyntaxError
from checks.support import action, case, engine, txn


def flags(a: bool, b: bool, c: bool, d: bool = False) -> dict:
    """Map four booleans onto four fields so a condition can be read as `a or b and c`."""
    return dict(country="AU" if a else "NZ", channel="phone" if b else "online",
                card_brand="paloma" if c else "tern", mcc="7995" if d else "5942")


A, B, C, D = 'country == "AU"', 'channel == "phone"', 'card_brand == "paloma"', 'mcc == "7995"'


class TestAndOr(unittest.TestCase):
    def test_and_requires_both(self):
        rules = [f"block: {A} and {B}"]
        self.assertEqual(action(rules, **flags(True, True, False)), "block")
        self.assertEqual(action(rules, **flags(True, False, False)), "allow")
        self.assertEqual(action(rules, **flags(False, True, False)), "allow")

    def test_or_requires_either(self):
        rules = [f"block: {A} or {B}"]
        self.assertEqual(action(rules, **flags(False, True, False)), "block")
        self.assertEqual(action(rules, **flags(False, False, False)), "allow")

    def test_and_binds_tighter_than_or(self):
        # a or (b and c): true when a is true, whatever c is.
        self.assertEqual(action([f"block: {A} or {B} and {C}"], **flags(True, False, False)), "block")

    def test_and_binds_tighter_than_or_in_a_four_term_chain(self):
        # (a and b) or (c and d): true when a and b are, even though c and d are false.
        self.assertEqual(action([f"block: {A} and {B} or {C} and {D}"], **flags(True, True, False, False)), "block")

    def test_every_combination_of_a_or_b_and_c(self):
        for a in (False, True):
            for b in (False, True):
                for c in (False, True):
                    with case(a=a, b=b, c=c):
                        want = "block" if (a or (b and c)) else "allow"
                        self.assertEqual(action([f"block: {A} or {B} and {C}"], **flags(a, b, c)), want)

    def test_long_or_chain(self):
        rule = "review: " + " or ".join(f'merchant == "Shop {i}"' for i in range(30))
        self.assertEqual(action([rule], merchant="Shop 29"), "review")
        self.assertEqual(action([rule], merchant="Shop 30"), "allow")

    def test_keywords_are_case_insensitive(self):
        self.assertEqual(action([f"block: {A} AND {B} Or {C}"], **flags(False, False, True)), "block")

    def test_value_containing_the_word_and(self):
        rules = ['allow: merchant == "Salt and Pepper Diner" and channel == "online"']
        self.assertEqual(action(rules, merchant="Salt and Pepper Diner"), "allow")
        d = engine(*rules).screen(txn(merchant="Salt and Pepper Diner"))
        self.assertEqual(d.rule_line, 1)

    def test_value_containing_the_word_or(self):
        rules = ['review: merchant == "North or South Travel"']
        self.assertEqual(action(rules, merchant="North or South Travel"), "review")
        self.assertEqual(action(rules, merchant="North"), "allow")

    def test_field_and_value_containing_and_or_letters(self):
        # card_brand contains "and"; "Orbit" starts with "or". Neither is a keyword.
        self.assertEqual(action(['review: card_brand == "orbit" and merchant == "Andover Florist"'],
                                card_brand="orbit", merchant="Andover Florist"), "review")

    def test_dangling_operator_is_a_syntax_error(self):
        for cond in (f"{A} and", f"or {A}", f"{A} and or {B}"):
            with case(cond=cond), self.assertRaises(RuleSyntaxError):
                engine(f"block: {cond}")


if __name__ == "__main__":
    unittest.main()
