import unittest
from decimal import Decimal

from courierpay.money import parse_money, pay_for, round_cents


class TestMoney(unittest.TestCase):
    def test_parse_money_reads_text_and_refuses_floats(self):
        self.assertEqual(parse_money("18.45"), Decimal("18.45"))
        with self.assertRaises(ValueError):
            parse_money(18.45)

    def test_pay_for_is_exact_and_not_rounded(self):
        # 15 minutes at 19.90 an hour
        self.assertEqual(pay_for(Decimal("19.90"), 15 * 60), Decimal("4.975"))


class TestRounding(unittest.TestCase):
    def test_round_cents_keeps_two_places(self):
        self.assertEqual(round_cents(Decimal("12.3049")), Decimal("12.30"))

    def test_half_a_cent_rounds_up(self):
        # 45 minutes at 19.90 an hour is exactly 14.925
        self.assertEqual(round_cents(Decimal("14.925")), Decimal("14.93"))


if __name__ == "__main__":
    unittest.main()
