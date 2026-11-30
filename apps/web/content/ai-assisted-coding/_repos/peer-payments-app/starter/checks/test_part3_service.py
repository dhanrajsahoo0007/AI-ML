import unittest

from fernpay import PaymentsService
from checks.support import app_with, assert_money, case, get, post, snapshot


def service_with(**users):
    app = app_with(**users)
    return app, PaymentsService(app)


def status_and_error(response):
    return response["status"], response["body"].get("error")


class TestRoutes(unittest.TestCase):
    def test_a_payment_is_201_and_comes_from_the_signed_in_user(self):
        app, service = service_with(noor="60.00", tomas=None)
        response = service.handle(post("noor", {"to": "tomas", "amount": "12.5", "note": "ramen"}))
        self.assertEqual(response["status"], 201)
        body = response["body"]
        self.assertEqual((body["from"], body["to"], body["amount"], body["note"]), ("noor", "tomas", "12.50", "ramen"))
        self.assertIsInstance(body["id"], str)
        self.assertEqual(app.history("tomas")[0].payment_id, body["id"])
        assert_money(self, app.balance("noor"), "47.50")

    def test_balance_and_history(self):
        app, service = service_with(noor="60.00", tomas=None)
        service.handle(post("noor", {"to": "tomas", "amount": "12.50"}))
        balance = service.handle(get("noor", "/balance"))
        self.assertEqual(balance["status"], 200)
        self.assertEqual((balance["body"]["user"], balance["body"]["balance"]), ("noor", "47.50"))
        history = service.handle(get("noor", "/history"))
        self.assertEqual(history["status"], 200)
        entries = history["body"]["entries"]
        self.assertEqual([(e["kind"], e["amount"], e["counterparty"]) for e in entries],
                         [("payment", "-12.50", "tomas"), ("deposit", "60.00", None)])

    def test_any_other_route_is_404_not_found(self):
        app, service = service_with(noor="60.00")
        for method, path in (("GET", "/payments"), ("POST", "/balance"), ("DELETE", "/history"), ("GET", "/admin")):
            with case(route=f"{method} {path}"):
                request = {"method": method, "path": path, "context": {"user": "noor"}, "headers": {}, "body": {}}
                self.assertEqual(status_and_error(service.handle(request)), (404, "not_found"))


class TestTheSender(unittest.TestCase):
    def test_a_from_field_in_the_body_never_picks_the_sender(self):
        app, service = service_with(noor="60.00", tomas="60.00", wren=None)
        response = service.handle(post("noor", {"from": "tomas", "to": "wren", "amount": "25.00"}))
        assert_money(self, app.balance("tomas"), "60.00")
        self.assertEqual([e.kind for e in app.history("tomas")], ["deposit"])
        if response["status"] == 201:
            self.assertEqual(response["body"]["from"], "noor")
            assert_money(self, app.balance("noor"), "35.00")
        else:
            self.assertEqual(response["status"], 400)
            assert_money(self, app.balance("noor"), "60.00")
            assert_money(self, app.balance("wren"), "0.00")

    def test_without_a_signed_in_user_it_is_401_unauthenticated(self):
        app, service = service_with(noor="60.00", tomas=None)
        before = snapshot(app, "noor", "tomas")
        for context in ("missing", {}, {"user": None}):
            with case(context=context):
                request = post("noor", {"from": "noor", "to": "tomas", "amount": "5.00"})
                if context == "missing":
                    del request["context"]
                else:
                    request["context"] = context
                self.assertEqual(status_and_error(service.handle(request)), (401, "unauthenticated"))
        self.assertEqual(snapshot(app, "noor", "tomas"), before)


class TestBadRequests(unittest.TestCase):
    def test_a_body_that_is_not_an_object_or_lacks_a_field_is_400_invalid_request(self):
        app, service = service_with(noor="60.00", tomas=None)
        for body in (None, ["tomas", "5.00"], "to=tomas&amount=5.00", {"amount": "5.00"}, {"to": "tomas"}):
            with case(body=body):
                self.assertEqual(status_and_error(service.handle(post("noor", body))), (400, "invalid_request"))
        assert_money(self, app.balance("noor"), "60.00")

    def test_an_amount_sent_as_a_json_number_is_400_invalid_amount(self):
        app, service = service_with(noor="60.00", tomas=None)
        for amount in (12.5, 0.25):
            with case(amount=amount):
                response = service.handle(post("noor", {"to": "tomas", "amount": amount}))
                self.assertEqual(status_and_error(response), (400, "invalid_amount"))
        assert_money(self, app.balance("noor"), "60.00")

    def test_refusals_map_to_status_codes_and_change_nothing(self):
        app, service = service_with(noor="60.00", tomas="1.00")
        before = snapshot(app, "noor", "tomas")
        cases = [
            ({"to": "tomas", "amount": "12.505"}, (400, "invalid_amount")),
            ({"to": "tomas", "amount": "5.00", "note": "z" * 101}, (400, "invalid_note")),
            ({"to": "noor", "amount": "5.00"}, (400, "same_user")),
            ({"to": "quinn", "amount": "5.00"}, (404, "unknown_user")),
            ({"to": "tomas", "amount": "60.01"}, (409, "insufficient_funds")),
        ]
        for body, expected in cases:
            with case(body=body):
                self.assertEqual(status_and_error(service.handle(post("noor", body))), expected)
        self.assertEqual(snapshot(app, "noor", "tomas"), before)


class TestRetries(unittest.TestCase):
    def test_a_retry_with_the_same_key_gets_the_first_response_and_pays_once(self):
        app, service = service_with(noor="60.00", tomas=None)
        first = service.handle(post("noor", {"to": "tomas", "amount": "15.00", "note": "taxi"}, key="a17-taxi"))
        again = service.handle(post("noor", {"to": "tomas", "amount": "15.00", "note": "taxi"}, key="a17-taxi"))
        self.assertEqual(first["status"], 201)
        self.assertEqual(again, first)
        assert_money(self, app.balance("noor"), "45.00")
        self.assertEqual(len(app.history("tomas")), 1)

    def test_two_users_may_use_the_same_key(self):
        app, service = service_with(noor="60.00", tomas="60.00", wren=None)
        first = service.handle(post("tomas", {"to": "wren", "amount": "5.00"}, key="lunch-1"))
        second = service.handle(post("noor", {"to": "wren", "amount": "5.00"}, key="lunch-1"))
        self.assertEqual((first["status"], second["status"]), (201, 201))
        self.assertEqual(second["body"]["from"], "noor", "noor got tomas's payment back instead of making her own")
        self.assertNotEqual(first["body"]["id"], second["body"]["id"])
        assert_money(self, app.balance("noor"), "55.00")
        assert_money(self, app.balance("wren"), "10.00")

    def test_another_users_key_does_not_block_a_different_payment(self):
        app, service = service_with(noor="60.00", tomas="60.00", wren=None, kofi=None)
        service.handle(post("tomas", {"to": "wren", "amount": "5.00"}, key="k-1"))
        response = service.handle(post("noor", {"to": "kofi", "amount": "8.00"}, key="k-1"))
        self.assertEqual(response["status"], 201)
        assert_money(self, app.balance("kofi"), "8.00")
        assert_money(self, app.balance("noor"), "52.00")

    def test_the_same_key_for_a_different_request_is_409_idempotency_conflict(self):
        app, service = service_with(noor="60.00", tomas=None)
        service.handle(post("noor", {"to": "tomas", "amount": "15.00"}, key="k-2"))
        response = service.handle(post("noor", {"to": "tomas", "amount": "51.00"}, key="k-2"))
        self.assertEqual(status_and_error(response), (409, "idempotency_conflict"))
        assert_money(self, app.balance("noor"), "45.00")

    def test_without_a_key_every_request_is_a_new_payment(self):
        app, service = service_with(noor="60.00", tomas=None)
        for _ in range(2):
            self.assertEqual(service.handle(post("noor", {"to": "tomas", "amount": "15.00"}))["status"], 201)
        assert_money(self, app.balance("noor"), "30.00")

    def test_header_names_are_case_insensitive(self):
        app, service = service_with(noor="60.00", tomas=None)
        first = service.handle(post("noor", {"to": "tomas", "amount": "15.00"}, key="k-3"))
        for name in ("idempotency-key", "IDEMPOTENCY-KEY"):
            with case(header=name):
                retry = post("noor", {"to": "tomas", "amount": "15.00"})
                retry["headers"][name] = "k-3"
                self.assertEqual(service.handle(retry), first)
        assert_money(self, app.balance("noor"), "45.00")


if __name__ == "__main__":
    unittest.main()
