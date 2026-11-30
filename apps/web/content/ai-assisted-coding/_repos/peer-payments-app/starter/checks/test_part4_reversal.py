import unittest

from checks.support import (FlakyClock, app_with, assert_audited, assert_money, assert_refused, case, rows,
                            snapshot)


def paid(noor="70.00", tomas="5.00", amount="26.30", note="wrong person"):
    """noor pays tomas by mistake. Returns the app and the payment id."""
    app = app_with(noor=noor, tomas=tomas, wren="15.00")
    return app, app.pay("noor", "tomas", amount, note=note)


class TestReversals(unittest.TestCase):
    def test_a_reversal_moves_the_money_back(self):
        app, payment_id = paid()
        app.reverse(payment_id, "tomas")
        assert_money(self, app.balance("noor"), "70.00")
        assert_money(self, app.balance("tomas"), "5.00")

    def test_a_reversal_keeps_the_payment_and_adds_one_entry_to_each_history(self):
        app, payment_id = paid()
        payment_rows = {user: app.history(user)[0] for user in ("noor", "tomas")}
        app.reverse(payment_id, "tomas")
        self.assertEqual(rows(app, "noor"), [("reversal", "26.30", "tomas"), ("payment", "-26.30", "tomas"),
                                             ("deposit", "70.00", None)])
        self.assertEqual(rows(app, "tomas"), [("reversal", "-26.30", "noor"), ("payment", "26.30", "noor"),
                                              ("deposit", "5.00", None)])
        for user in ("noor", "tomas"):
            with case(user=user):
                reversal, payment = app.history(user)[0], app.history(user)[1]
                self.assertEqual(reversal.payment_id, payment_id)
                before = payment_rows[user]
                self.assertEqual((payment.kind, payment.amount, payment.counterparty, payment.note, payment.payment_id,
                                  payment.at), (before.kind, before.amount, before.counterparty, before.note,
                                                before.payment_id, before.at), "the payment's own entry was edited")

    def test_every_balance_is_explained_by_its_history(self):
        app, payment_id = paid()
        app.pay("tomas", "wren", "4.00")
        app.reverse(payment_id, "tomas")
        app.pay("wren", "noor", "11.11", note="refund for snacks")
        assert_audited(self, app, "noor", "tomas", "wren")
        total = sum(app.balance(user) for user in ("noor", "tomas", "wren"))
        self.assertEqual(str(total), "90.00")

    def test_only_the_recipient_can_reverse(self):
        app, payment_id = paid()
        before = snapshot(app, "noor", "tomas", "wren")
        for user in ("noor", "wren", "quinn"):
            with case(user=user):
                assert_refused(self, "not_allowed", app.reverse, payment_id, user)
        self.assertEqual(snapshot(app, "noor", "tomas", "wren"), before)

    def test_a_payment_is_reversed_at_most_once(self):
        app, payment_id = paid()
        app.reverse(payment_id, "tomas")
        before = snapshot(app, "noor", "tomas")
        assert_refused(self, "already_reversed", app.reverse, payment_id, "tomas")
        self.assertEqual(snapshot(app, "noor", "tomas"), before)

    def test_a_reversal_needs_the_money_to_still_be_there(self):
        app, payment_id = paid()
        app.pay("tomas", "wren", "20.00")  # tomas now has 11.30 of the 26.30
        before = snapshot(app, "noor", "tomas", "wren")
        assert_refused(self, "insufficient_funds", app.reverse, payment_id, "tomas")
        self.assertEqual(snapshot(app, "noor", "tomas", "wren"), before)
        app.deposit("tomas", "15.00")
        app.reverse(payment_id, "tomas")
        assert_money(self, app.balance("noor"), "70.00")
        assert_money(self, app.balance("tomas"), "0.00")

    def test_a_reversal_that_fails_part_way_can_be_tried_again(self):
        clock = FlakyClock()
        app = app_with(clock, noor="70.00", tomas="5.00")
        payment_id = app.pay("noor", "tomas", "26.30")
        clock.fail_next_call()
        try:
            app.reverse(payment_id, "tomas")
        except Exception:
            clock.fail_next_call(False)
            assert_money(self, app.balance("tomas"), "31.30")
            app.reverse(payment_id, "tomas")
        clock.fail_next_call(False)
        assert_money(self, app.balance("noor"), "70.00")
        assert_money(self, app.balance("tomas"), "5.00")
        assert_audited(self, app, "noor", "tomas")

    def test_an_unknown_payment_is_not_found(self):
        app, _ = paid()
        assert_refused(self, "not_found", app.reverse, "no-such-payment", "tomas")

    def test_a_payment_made_by_accepting_a_request_can_be_reversed(self):
        app = app_with(noor="5.00", tomas="50.00")
        request_id = app.request_payment("noor", "tomas", "12.00", note="tickets")
        payment_id = app.respond(request_id, "tomas", True)
        app.reverse(payment_id, "noor")
        assert_money(self, app.balance("tomas"), "50.00")
        assert_money(self, app.balance("noor"), "5.00")
        self.assertEqual([kind for kind, _, _ in rows(app, "tomas")], ["reversal", "payment", "deposit"])


if __name__ == "__main__":
    unittest.main()
