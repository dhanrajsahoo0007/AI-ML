import unittest

from screening.errors import RuleSyntaxError
from checks.support import action, case, engine
from checks.test_part2 import A, B, C, D, flags


class TestParentheses(unittest.TestCase):
    def test_parentheses_override_precedence(self):
        # (a or b) and c is false when c is false, unlike a or b and c.
        self.assertEqual(action([f"block: ({A} or {B}) and {C}"], **flags(True, False, False)), "allow")
        self.assertEqual(action([f"block: ({A} or {B}) and {C}"], **flags(False, True, True)), "block")

    def test_right_side_grouping(self):
        # a and (b or c): false when a is false.
        self.assertEqual(action([f"block: {A} and ({B} or {C})"], **flags(False, True, True)), "allow")
        self.assertEqual(action([f"block: {A} and ({B} or {C})"], **flags(True, False, True)), "block")

    def test_nested_parentheses(self):
        rule = f"block: {A} and ({B} or ({C} and {D}))"
        self.assertEqual(action([rule], **flags(True, False, True, True)), "block")
        self.assertEqual(action([rule], **flags(True, False, True, False)), "allow")

    def test_redundant_parentheses(self):
        self.assertEqual(action([f"block: ((({A})))"], **flags(True, False, False)), "block")

    def test_deep_nesting(self):
        rule = "block: " + "(" * 60 + A + ")" * 60
        self.assertEqual(action([rule], **flags(True, False, False)), "block")

    def test_parenthesis_inside_a_quoted_value(self):
        rules = ['review: merchant == "Kiosk (Pier 3)" or merchant == ")("']
        self.assertEqual(action(rules, merchant="Kiosk (Pier 3)"), "review")
        self.assertEqual(action(rules, merchant=")("), "review")

    def test_unbalanced_parentheses_report_the_line(self):
        for cond in (f"({A} or {B}", f"{A})", f"(({A}) and {B}", ")("):
            with case(cond=cond):
                with self.assertRaises(RuleSyntaxError) as cm:
                    engine("# rules", f"block: {cond}")
                self.assertEqual(cm.exception.line, 2)

    def test_empty_parentheses_are_an_error(self):
        with self.assertRaises(RuleSyntaxError):
            engine(f"block: () or {A}")


if __name__ == "__main__":
    unittest.main()
