import unittest
from decimal import Decimal

from courierpay.money import parse_money, pay_for, round_cents
from checks.support import case


class TestRoundCents(unittest.TestCase):
    def test_half_a_cent_rounds_up(self):
        table = {"14.925": "14.93", "5.325": "5.33", "0.005": "0.01", "2.345": "2.35", "137.485": "137.49",
                 "2.344": "2.34", "2.3449999": "2.34", "4.975": "4.98", "0.0049": "0.00"}
        for exact, cents in table.items():
            with case(exact=exact):
                self.assertEqual(str(round_cents(Decimal(exact))), cents)

    def test_whole_amounts_get_two_places(self):
        self.assertEqual(str(round_cents(Decimal("7"))), "7.00")
        self.assertEqual(str(round_cents(Decimal("0"))), "0.00")


class TestPayFor(unittest.TestCase):
    def test_pay_is_exact_and_not_rounded(self):
        self.assertEqual(pay_for(Decimal("19.90"), 900), Decimal("4.975"))
        self.assertEqual(pay_for(Decimal("18.45"), 37 * 60), Decimal("11.3775"))
        self.assertEqual(pay_for(Decimal("18.45"), 1), Decimal("0.005125"))

    def test_parse_money_refuses_what_is_not_a_rate(self):
        for bad in (18.45, "18.455", "-1.00", "abc", "NaN", True, None):
            with case(value=bad):
                with self.assertRaises(ValueError):
                    parse_money(bad)
        self.assertEqual(parse_money(" 18.45 "), Decimal("18.45"))


if __name__ == "__main__":
    unittest.main()
