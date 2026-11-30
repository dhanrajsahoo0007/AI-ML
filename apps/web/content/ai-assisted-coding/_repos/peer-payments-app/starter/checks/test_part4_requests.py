import unittest
from decimal import Decimal

from checks.support import (FlakyClock, app_with, assert_audited, assert_money, assert_refused, case, rows,
                            snapshot)


class TestRequests(unittest.TestCase):
    def test_a_request_moves_no_money_until_it_is_answered(self):
        app = app_with(noor="10.00", tomas="50.00")
        before = snapshot(app, "noor", "tomas")
        request_id = app.request_payment("noor", "tomas", "18.40", note="pizza")
        self.assertIsInstance(request_id, str)
        self.assertEqual(snapshot(app, "noor", "tomas"), before)

    def test_an_accepted_request_becomes_a_payment_to_the_requester(self):
        app = app_with(noor="10.00", tomas="50.00")
        request_id = app.request_payment("noor", "tomas", "18.40", note="pizza")
        payment_id = app.respond(request_id, "tomas", True)
        self.assertIsInstance(payment_id, str)
        assert_money(self, app.balance("tomas"), "31.60")
        assert_money(self, app.balance("noor"), "28.40")
        paid, received = app.history("tomas")[0], app.history("noor")[0]
        self.assertEqual((paid.kind, str(paid.amount), paid.counterparty, paid.note, paid.payment_id),
                         ("payment", "-18.40", "noor", "pizza", payment_id))
        self.assertEqual((received.kind, str(received.amount), received.counterparty, received.payment_id),
                         ("payment", "18.40", "tomas", payment_id))

    def test_a_declined_request_moves_nothing_and_stays_declined(self):
        app = app_with(noor="10.00", tomas="50.00")
        request_id = app.request_payment("noor", "tomas", "18.40")
        before = snapshot(app, "noor", "tomas")
        self.assertIsNone(app.respond(request_id, "tomas", False))
        self.assertEqual(snapshot(app, "noor", "tomas"), before)
        assert_refused(self, "not_pending", app.respond, request_id, "tomas", True)
        assert_refused(self, "not_pending", app.respond, request_id, "tomas", False)
        self.assertEqual(snapshot(app, "noor", "tomas"), before)

    def test_an_accepted_request_cannot_be_answered_again(self):
        app = app_with(noor="10.00", tomas="50.00")
        request_id = app.request_payment("noor", "tomas", "18.40")
        app.respond(request_id, "tomas", True)
        assert_refused(self, "not_pending", app.respond, request_id, "tomas", True)
        assert_refused(self, "not_pending", app.respond, request_id, "tomas", False)
        assert_money(self, app.balance("tomas"), "31.60")

    def test_only_the_payer_can_answer(self):
        app = app_with(noor="10.00", tomas="50.00", wren="50.00")
        request_id = app.request_payment("noor", "tomas", "18.40")
        for user in ("noor", "wren", "quinn"):
            with case(user=user):
                assert_refused(self, "not_allowed", app.respond, request_id, user, True)
        assert_money(self, app.balance("wren"), "50.00")
        app.respond(request_id, "tomas", True)
        assert_money(self, app.balance("tomas"), "31.60")

    def test_accepting_without_enough_money_keeps_the_request_pending(self):
        app = app_with(noor="10.00", tomas="5.00")
        request_id = app.request_payment("noor", "tomas", "18.40")
        before = snapshot(app, "noor", "tomas")
        assert_refused(self, "insufficient_funds", app.respond, request_id, "tomas", True)
        self.assertEqual(snapshot(app, "noor", "tomas"), before)
        app.deposit("tomas", "20.00")
        app.respond(request_id, "tomas", True)
        assert_money(self, app.balance("tomas"), "6.60")
        assert_money(self, app.balance("noor"), "28.40")

    def test_an_accept_that_fails_part_way_leaves_the_request_pending(self):
        clock = FlakyClock()
        app = app_with(clock, noor="10.00", tomas="50.00")
        request_id = app.request_payment("noor", "tomas", "18.40")
        clock.fail_next_call()
        try:
            app.respond(request_id, "tomas", True)
        except Exception:
            clock.fail_next_call(False)
            assert_money(self, app.balance("tomas"), "50.00")
            app.respond(request_id, "tomas", True)
        clock.fail_next_call(False)
        assert_money(self, app.balance("tomas"), "31.60")
        assert_money(self, app.balance("noor"), "28.40")
        assert_audited(self, app, "noor", "tomas")

    def test_an_unknown_request_is_not_found(self):
        app = app_with(noor="10.00", tomas="50.00")
        assert_refused(self, "not_found", app.respond, "no-such-request", "tomas", True)

    def test_a_request_is_checked_like_a_payment_and_a_refused_one_leaves_nothing(self):
        app = app_with(noor="10.00", tomas="50.00")
        before = snapshot(app, "noor", "tomas")
        assert_refused(self, "same_user", app.request_payment, "noor", "noor", "5.00")
        assert_refused(self, "unknown_user", app.request_payment, "noor", "quinn", "5.00")
        assert_refused(self, "unknown_user", app.request_payment, "quinn", "tomas", "5.00")
        for amount in ("5.005", "0", "10000.01", 5.0, Decimal("-2.00")):
            with case(amount=amount):
                assert_refused(self, "invalid_amount", app.request_payment, "noor", "tomas", amount)
        assert_refused(self, "invalid_note", app.request_payment, "noor", "tomas", "5.00", note="n" * 101)
        self.assertEqual(snapshot(app, "noor", "tomas"), before)

    def test_requests_are_answered_independently(self):
        app = app_with(noor="10.00", tomas="50.00", wren="50.00")
        to_tomas = app.request_payment("noor", "tomas", "7.00")
        to_wren = app.request_payment("noor", "wren", "9.00")
        app.respond(to_wren, "wren", True)
        app.respond(to_tomas, "tomas", False)
        self.assertEqual(rows(app, "noor"), [("payment", "9.00", "wren"), ("deposit", "10.00", None)])
        assert_audited(self, app, "noor", "tomas", "wren")


if __name__ == "__main__":
    unittest.main()
