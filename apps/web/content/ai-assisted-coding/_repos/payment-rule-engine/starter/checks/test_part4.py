import io
import random
import tempfile
import unittest
from pathlib import Path

from screening import cli
from screening.errors import RuleSyntaxError
from checks.support import action, case, engine

DATA = Path(__file__).resolve().parent.parent / "data"


class TestAmounts(unittest.TestCase):
    def test_ordering_operators_at_the_boundary(self):
        table = {
            ">": ("5000.01", "5000.00"), ">=": ("5000.00", "4999.99"),
            "<": ("4999.99", "5000.00"), "<=": ("5000.00", "5000.01"),
            "==": ("5000.00", "5000.01"), "!=": ("5000.01", "5000.00"),
        }
        for op, (hit, miss) in table.items():
            with case(op=op):
                self.assertEqual(action([f"review: amount {op} 5000"], amount=hit), "review")
                self.assertEqual(action([f"review: amount {op} 5000"], amount=miss), "allow")

    def test_amount_compares_as_a_number_not_as_text(self):
        # As text, "950.00" sorts after "5000".
        self.assertEqual(action(["review: amount >= 5000"], amount="950.00"), "allow")
        self.assertEqual(action(["review: amount < 5000"], amount="950.00"), "review")
        self.assertEqual(action(["review: amount > 99.5"], amount="100"), "review")

    def test_trailing_zeros_do_not_change_an_amount(self):
        self.assertEqual(action(["review: amount == 120.5"], amount="120.50"), "review")
        self.assertEqual(action(["review: amount != 120.5"], amount="120.500"), "allow")

    def test_amounts_compare_exactly_beyond_float_precision(self):
        # 20 significant digits: equal as floats, different as money.
        self.assertEqual(action(["block: amount > 12345678901234567.89"], amount="12345678901234567.90"), "block")
        self.assertEqual(action(["block: amount == 12345678901234567.89"], amount="12345678901234567.90"), "allow")

    def test_field_on_the_right_side(self):
        self.assertEqual(action(["review: 5000 <= amount"], amount="5000"), "review")
        self.assertEqual(action(["review: 5000 <= amount"], amount="4999.99"), "allow")
        self.assertEqual(action(['block: "ZZ" == country'], country="ZZ"), "block")
        self.assertEqual(action(["review: 100 > amount"], amount="99.99"), "review")

    def test_field_compared_with_a_field(self):
        rules = ["review: country != issuer_country and amount > 2500"]
        self.assertEqual(action(rules, country="NZ", issuer_country="BR", amount="2600"), "review")
        self.assertEqual(action(rules, country="NZ", issuer_country="NZ", amount="2600"), "allow")

    def test_not_equal_on_a_string(self):
        self.assertEqual(action(['allow: currency != "NZD"'], currency="AUD"), "allow")
        self.assertEqual(action(['block: currency != "NZD"'], currency="NZD"), "allow")


class TestRuleErrors(unittest.TestCase):
    def assert_rule_error(self, condition: str):
        with self.assertRaises(RuleSyntaxError) as cm:
            engine("# rules", "", 'allow: country == "NZ"', f"block: {condition}")
        self.assertEqual(cm.exception.line, 4, condition)
        self.assertIn("line 4", str(cm.exception))

    def test_type_mismatches_are_rejected(self):
        for cond in ('country > "AU"', "country == 5", 'amount == "100"', 'amount >= "5000"'):
            with case(cond=cond):
                self.assert_rule_error(cond)

    def test_comparing_two_constants_is_rejected(self):
        self.assert_rule_error('"ZZ" == "ZZ"')

    def test_unterminated_string(self):
        self.assert_rule_error('merchant == "Pebble Post')

    def test_missing_operand(self):
        for cond in ("amount >=", '== "ZZ"', "amount 5000", "country"):
            with case(cond=cond):
                self.assert_rule_error(cond)

    def test_trailing_tokens(self):
        for cond in ('country == "NZ" "AU"', 'country == "NZ" channel == "phone"', "amount > 5 5"):
            with case(cond=cond):
                self.assert_rule_error(cond)

    def test_bad_characters_and_numbers(self):
        for cond in ("amount > 5,000", "amount > 1.2.3", "amount = 5", "amount > -", 'country == "NZ" & 1'):
            with case(cond=cond):
                self.assert_rule_error(cond)

    def test_random_garbage_only_raises_rule_syntax_error(self):
        rng = random.Random(20261125)
        pieces = ['country', 'amount', '"NZ"', '5000', '12.5', '==', '!=', '>=', '<', 'and', 'or', '(', ')',
                  '"', '=', '!', '#', ':', '\\', 'AND']
        for _ in range(400):
            cond = " ".join(rng.choice(pieces) for _ in range(rng.randint(1, 7)))
            try:
                engine(f"block: {cond}")
            except RuleSyntaxError as exc:
                self.assertEqual(exc.line, 1, cond)
            except Exception as exc:  # anything else is a crash
                self.fail(f"{cond!r} raised {type(exc).__name__}: {exc}")


class TestCli(unittest.TestCase):
    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        code = cli.main(list(argv), out=out, err=err)
        return code, out.getvalue(), err.getvalue()

    def test_sample_files_give_the_expected_decisions(self):
        code, out, _ = self.run_cli(str(DATA / "rules_full.txt"), str(DATA / "transactions.csv"))
        self.assertEqual(code, 0)
        got = dict((row.split(",")[0], tuple(row.split(",")[1:])) for row in out.splitlines()[1:])
        want = {
            "t-1001": ("allow", ""), "t-1002": ("allow", ""), "t-1003": ("allow", ""),
            "t-1004": ("allow", "4"), "t-1005": ("allow", ""), "t-1006": ("review", "5"),
            "t-1007": ("review", "8"), "t-1008": ("block", "6"), "t-1009": ("allow", ""),
            "t-1010": ("allow", "9"), "t-1011": ("review", "8"), "t-1012": ("block", "6"),
            "t-1013": ("allow", ""), "t-1014": ("block", "3"), "t-1015": ("block", "3"),
            "t-1016": ("review", "7"),
        }
        self.assertEqual(got, want)

    def test_bad_rules_file_exits_2_with_the_line(self):
        with tempfile.TemporaryDirectory() as tmp:
            rules = Path(tmp) / "rules.txt"
            rules.write_text('# rules\nblock: country == "ZZ"\n\nreview: amount >= 50 and\n', encoding="utf-8")
            code, out, err = self.run_cli(str(rules), str(DATA / "transactions.csv"))
        self.assertEqual(code, 2)
        self.assertIn("line 4", err)
        self.assertNotIn("Traceback", err)


if __name__ == "__main__":
    unittest.main()
