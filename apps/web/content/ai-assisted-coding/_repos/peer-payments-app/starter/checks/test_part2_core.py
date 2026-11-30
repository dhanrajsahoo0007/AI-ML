import unittest
from datetime import timedelta
from decimal import Decimal

from fernpay import PaymentsApp
from checks.support import (FlakyClock, StillClock, app_with, assert_audited, assert_money, assert_refused, case,
                            rows, snapshot)


class TestUsers(unittest.TestCase):
    def test_a_new_user_has_a_zero_balance_and_no_history(self):
        app = app_with(noor=None)
        assert_money(self, app.balance("noor"), "0.00")
        self.assertEqual(app.history("noor"), [])

    def test_creating_a_user_twice_is_refused(self):
        app = app_with(noor="15.00")
        assert_refused(self, "duplicate_user", app.create_user, "noor")
        assert_money(self, app.balance("noor"), "15.00")

    def test_a_user_who_was_never_created_is_unknown(self):
        app = app_with(noor="15.00")
        assert_refused(self, "unknown_user", app.deposit, "quinn", "5.00")
        assert_refused(self, "unknown_user", app.pay, "quinn", "noor", "5.00")
        assert_refused(self, "unknown_user", app.balance, "quinn")
        assert_refused(self, "unknown_user", app.history, "quinn")


class TestDeposits(unittest.TestCase):
    def test_a_deposit_adds_money_and_one_entry(self):
        app = app_with(noor=None)
        app.deposit("noor", "25.00")
        assert_money(self, app.balance("noor"), "25.00")
        (entry,) = app.history("noor")
        self.assertEqual((entry.kind, entry.counterparty, entry.note, entry.payment_id), ("deposit", None, None, None))
        assert_money(self, entry.amount, "25.00")


class TestPayments(unittest.TestCase):
    def test_a_payment_moves_exactly_the_amount_with_its_note_on_both_sides(self):
        app = app_with(noor="80.00", tomas="5.00")
        payment_id = app.pay("noor", "tomas", "31.40", note="concert tickets")
        self.assertIsInstance(payment_id, str)
        assert_money(self, app.balance("noor"), "48.60")
        assert_money(self, app.balance("tomas"), "36.40")
        sent, received = app.history("noor")[0], app.history("tomas")[0]
        self.assertEqual((sent.kind, str(sent.amount), sent.counterparty, sent.note, sent.payment_id),
                         ("payment", "-31.40", "tomas", "concert tickets", payment_id))
        self.assertEqual((received.kind, str(received.amount), received.counterparty, received.note,
                          received.payment_id), ("payment", "31.40", "noor", "concert tickets", payment_id))

    def test_the_note_is_optional(self):
        app = app_with(noor="80.00", tomas=None)
        app.pay("noor", "tomas", "2.00")
        self.assertIsNone(app.history("noor")[0].note)
        self.assertIsNone(app.history("tomas")[0].note)

    def test_every_payment_gets_its_own_id(self):
        app = app_with(noor="80.00", tomas=None)
        ids = {app.pay("noor", "tomas", "1.00") for _ in range(5)}
        self.assertEqual(len(ids), 5)

    def test_paying_the_whole_balance_is_fine(self):
        app = app_with(noor="42.80", tomas=None)
        app.pay("noor", "tomas", "42.80")
        assert_money(self, app.balance("noor"), "0.00")
        assert_money(self, app.balance("tomas"), "42.80")

    def test_one_cent_more_than_the_balance_is_refused_and_nothing_changes(self):
        app = app_with(noor="42.80", tomas="3.00")
        before = snapshot(app, "noor", "tomas")
        assert_refused(self, "insufficient_funds", app.pay, "noor", "tomas", "42.81")
        self.assertEqual(snapshot(app, "noor", "tomas"), before)

    def test_paying_yourself_is_refused(self):
        app = app_with(noor="42.80")
        before = snapshot(app, "noor")
        assert_refused(self, "same_user", app.pay, "noor", "noor", "1.00")
        self.assertEqual(snapshot(app, "noor"), before)


class TestMoney(unittest.TestCase):
    def test_amounts_come_back_as_decimals_with_two_places(self):
        app = app_with(noor=None, tomas=None)
        app.deposit("noor", "12.5")
        app.deposit("noor", "7")
        app.deposit("noor", Decimal("0.3"))
        assert_money(self, app.balance("noor"), "19.80")
        app.pay("noor", "tomas", Decimal("4.25"))
        assert_money(self, app.balance("tomas"), "4.25")
        for entry in app.history("noor") + app.history("tomas"):
            with case(entry=entry):
                self.assertIsInstance(entry.amount, Decimal)
                self.assertEqual(entry.amount.as_tuple().exponent, -2)

    def test_every_cent_arrives(self):
        # Each of these loses a cent when it is turned into cents through a float: 0.29 * 100 is 28.999...
        app = app_with(noor=None, tomas=None)
        total = Decimal("0.00")
        for text in ("0.29", "0.57", "1.15", "4.35", "19.99", "1234.56"):
            with case(amount=text):
                app.deposit("noor", text)
                total += Decimal(text)
                assert_money(self, app.balance("noor"), str(total))
        app.pay("noor", "tomas", "19.99")
        assert_money(self, app.balance("tomas"), "19.99")

    def test_a_balance_stays_exact_however_many_deposits_it_takes(self):
        app = app_with(noor=None)
        for _ in range(30):
            app.deposit("noor", "9999.99")
        app.deposit("noor", "0.03")
        assert_money(self, app.balance("noor"), "299999.73")

    def test_more_than_two_decimal_places_is_refused_not_rounded(self):
        app = app_with(noor="50.00", tomas=None)
        before = snapshot(app, "noor", "tomas")
        for amount in ("12.505", "0.001", "9.999", "0.004", Decimal("1.005")):
            with case(amount=amount):
                assert_refused(self, "invalid_amount", app.deposit, "noor", amount)
                assert_refused(self, "invalid_amount", app.pay, "noor", "tomas", amount)
        self.assertEqual(snapshot(app, "noor", "tomas"), before)

    def test_a_float_is_refused_even_when_it_looks_exact(self):
        app = app_with(noor="50.00", tomas=None)
        for amount in (12.5, 0.25, 3.0):
            with case(amount=amount):
                assert_refused(self, "invalid_amount", app.deposit, "noor", amount)
                assert_refused(self, "invalid_amount", app.pay, "noor", "tomas", amount)
        assert_money(self, app.balance("noor"), "50.00")

    def test_zero_negative_and_malformed_amounts_are_refused(self):
        app = app_with(noor="50.00", tomas=None)
        bad = ["0", "0.00", "-5.00", "abc", "", "NaN", "Infinity", "1e3", " 12.00", "12,50", "12.", ".5", None,
               Decimal("0"), Decimal("-1.00"), Decimal("NaN"), Decimal("Infinity")]
        for amount in bad:
            with case(amount=amount):
                assert_refused(self, "invalid_amount", app.deposit, "noor", amount)
                assert_refused(self, "invalid_amount", app.pay, "noor", "tomas", amount)
        assert_money(self, app.balance("noor"), "50.00")

    def test_one_amount_is_at_most_ten_thousand(self):
        app = app_with(noor=None, tomas=None)
        app.deposit("noor", "10000.00")
        app.deposit("noor", "10000")
        assert_refused(self, "invalid_amount", app.deposit, "noor", "10000.01")
        assert_refused(self, "invalid_amount", app.pay, "noor", "tomas", Decimal("10000.01"))
        app.pay("noor", "tomas", "10000.00")
        assert_money(self, app.balance("noor"), "10000.00")
        assert_money(self, app.balance("tomas"), "10000.00")


class TestCheckBeforeChanging(unittest.TestCase):
    def test_an_unknown_recipient_leaves_the_sender_untouched(self):
        app = app_with(noor="50.00")
        before = snapshot(app, "noor")
        assert_refused(self, "unknown_user", app.pay, "noor", "quinn", "20.00")
        self.assertEqual(snapshot(app, "noor"), before)

    def test_a_bad_note_is_refused_before_any_money_moves(self):
        app = app_with(noor="50.00", tomas=None)
        before = snapshot(app, "noor", "tomas")
        assert_refused(self, "invalid_note", app.pay, "noor", "tomas", "20.00", note="x" * 101)
        assert_refused(self, "invalid_note", app.pay, "noor", "tomas", "20.00", note=42)
        self.assertEqual(snapshot(app, "noor", "tomas"), before)
        app.pay("noor", "tomas", "20.00", note="y" * 100)
        self.assertEqual(app.history("tomas")[0].note, "y" * 100)


class TestHistory(unittest.TestCase):
    EXPECTED = [("payment", "1.50", "tomas"), ("payment", "-6.00", "wren"), ("payment", "-5.00", "tomas"),
                ("deposit", "50.00", None)]

    def test_newest_first_as_the_clock_moves(self):
        clock = StillClock()
        app = app_with(clock, noor="50.00", tomas=None, wren=None)
        clock.advance(60)
        app.pay("noor", "tomas", "5.00")
        clock.advance(60)
        app.pay("noor", "wren", "6.00")
        clock.advance(60)
        app.pay("tomas", "noor", "1.50")
        self.assertEqual(rows(app, "noor"), self.EXPECTED)

    def test_newest_first_when_everything_happens_at_the_same_instant(self):
        app = app_with(StillClock(), noor="50.00", tomas=None, wren=None)
        app.pay("noor", "tomas", "5.00")
        app.pay("noor", "wren", "6.00")
        app.pay("tomas", "noor", "1.50")
        self.assertEqual(rows(app, "noor"), self.EXPECTED)

    def test_each_entry_carries_the_time_from_the_app_clock(self):
        clock = StillClock()
        app = app_with(clock, noor="50.00", tomas=None)
        first = clock.now()
        later = clock.advance(3600)
        app.pay("noor", "tomas", "5.00")
        self.assertEqual([e.at for e in app.history("noor")], [later, first])
        self.assertEqual(app.history("tomas")[0].at, later)

    def test_with_no_clock_the_app_stamps_aware_utc_times(self):
        app = PaymentsApp()
        app.create_user("noor")
        app.deposit("noor", "5.00")
        at = app.history("noor")[0].at
        self.assertIsNotNone(at.tzinfo, "the default clock gives naive times: which clock does the app use?")
        self.assertEqual(at.utcoffset(), timedelta(0))


class TestAllOrNothing(unittest.TestCase):
    """The clock fails once, part-way through an operation, the way a database write can."""

    def test_a_payment_that_fails_part_way_leaves_nothing_behind(self):
        clock = FlakyClock()
        app = app_with(clock, noor="50.00", tomas=None)
        before = snapshot(app, "noor", "tomas")
        clock.fail_next_call()
        failed = False
        try:
            app.pay("noor", "tomas", "20.00", note="tickets")
        except Exception:
            failed = True
        clock.fail_next_call(False)
        if failed:
            self.assertEqual(snapshot(app, "noor", "tomas"), before, "a failed payment left part of itself behind")
        assert_audited(self, app, "noor", "tomas")
        app.pay("noor", "tomas", "20.00")
        assert_money(self, app.balance("tomas"), "20.00" if failed else "40.00")
        assert_audited(self, app, "noor", "tomas")

    def test_a_deposit_that_fails_part_way_leaves_nothing_behind(self):
        clock = FlakyClock()
        app = app_with(clock, noor="50.00")
        before = snapshot(app, "noor")
        clock.fail_next_call()
        failed = False
        try:
            app.deposit("noor", "10.00")
        except Exception:
            failed = True
        clock.fail_next_call(False)
        if failed:
            self.assertEqual(snapshot(app, "noor"), before, "a failed deposit left part of itself behind")
        assert_audited(self, app, "noor")


if __name__ == "__main__":
    unittest.main()
