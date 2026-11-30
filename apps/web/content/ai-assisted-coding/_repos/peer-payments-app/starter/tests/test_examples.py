"""Three example tests from the interviewer. They show the style and the entry points. They are not the spec:
write your own next to them."""
import unittest
from decimal import Decimal

from fernpay import PaymentError, PaymentsApp, PaymentsService
from fernpay.clock import FixedClock


def make_app():
    clock = FixedClock()
    app = PaymentsApp(clock=clock)
    app.create_user("noor")
    app.create_user("tomas")
    app.deposit("noor", "60.00")
    clock.advance(minutes=5)
    return app


class TestCore(unittest.TestCase):
    def test_a_payment_moves_money_and_shows_in_both_histories(self):
        app = make_app()
        payment_id = app.pay("noor", "tomas", "12.50", note="ramen")
        self.assertEqual(app.balance("noor"), Decimal("47.50"))
        self.assertEqual(app.balance("tomas"), Decimal("12.50"))
        sent, received = app.history("noor")[0], app.history("tomas")[0]
        self.assertEqual((sent.kind, sent.amount, sent.counterparty, sent.note),
                         ("payment", Decimal("-12.50"), "tomas", "ramen"))
        self.assertEqual((received.kind, received.amount, received.counterparty),
                         ("payment", Decimal("12.50"), "noor"))
        self.assertEqual(sent.payment_id, payment_id)
        self.assertEqual(received.payment_id, payment_id)

    def test_a_payment_larger_than_the_balance_is_refused(self):
        app = make_app()
        with self.assertRaises(PaymentError) as caught:
            app.pay("noor", "tomas", "60.01")
        self.assertEqual(caught.exception.code, "insufficient_funds")
        self.assertEqual(app.balance("noor"), Decimal("60.00"))


class TestService(unittest.TestCase):
    def test_the_service_pays_from_the_signed_in_user(self):
        app = make_app()
        service = PaymentsService(app)
        response = service.handle({
            "method": "POST",
            "path": "/payments",
            "context": {"user": "noor"},
            "headers": {"Idempotency-Key": "ex-1"},
            "body": {"to": "tomas", "amount": "20.00"},
        })
        self.assertEqual(response["status"], 201)
        self.assertEqual(response["body"]["from"], "noor")
        self.assertEqual(app.balance("noor"), Decimal("40.00"))


if __name__ == "__main__":
    unittest.main()
