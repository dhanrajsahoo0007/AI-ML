"""A seeded run of mixed operations against a small model written from the README alone. After every step the
app and the model must agree on the outcome, on every balance and on every history, newest first. The clock
often stands still, so many entries share a time. An operation that breaks two rules at once is skipped, so
the order in which an app checks its rules does not matter."""
import random
import unittest
from collections import Counter
from decimal import Decimal

from checks.support import StillClock, app_with, assert_money, call, case

USERS = ("noor", "tomas", "wren", "kofi", "ines")
MAX = Decimal("10000.00")
BAD_AMOUNTS = ("0", "0.00", "-3.00", "7.005", "0.001", "10000.01", "12,50", "1e2", "NaN", "", 2.5, None)
NOTES = (None, None, "rent", "bus fare", "ramen", "n" * 100)


def valid_amount(rng, most):
    """A valid amount from 0.01 to `most`, the way a caller might send it: text with 0, 1 or 2 decimals, or a
    Decimal. Returns (what is sent, its value)."""
    cents = rng.randint(1, max(1, int(most * 100)))
    value = Decimal(cents).scaleb(-2)
    shape = rng.random()
    if shape < 0.15 and cents % 100 == 0:
        return str(cents // 100), value
    if shape < 0.3 and cents % 10 == 0:
        return f"{value:.1f}", value
    if shape < 0.4:
        return Decimal(f"{value:.2f}"), value
    return f"{value:.2f}", value


class Model:
    def __init__(self):
        self.balance = {user: Decimal("0.00") for user in USERS}
        self.history = {user: [] for user in USERS}  # oldest first: (kind, amount, counterparty, note, payment id)
        self.payments = []  # [payment id, sender, recipient, amount, reversed]
        self.requests = []  # [request id, requester, payer, amount, note, state]

    def add(self, user, kind, amount, counterparty, note, payment_id):
        self.balance[user] += amount
        self.history[user].append((kind, str(amount), counterparty, note, payment_id))

    def move(self, payer, payee, amount, kind, note, payment_id):
        self.add(payer, kind, -amount, payee, note, payment_id)
        self.add(payee, kind, amount, payer, note, payment_id)


class TestAgainstAModel(unittest.TestCase):
    def test_a_seeded_run_of_600_operations(self):
        rng = random.Random(20261130)
        clock = StillClock()
        app = app_with(clock, **{user: None for user in USERS})
        model = Model()
        seen = Counter()
        steps = 0
        while steps < 600:
            maker = rng.choices([self.deposit, self.pay, self.request, self.respond, self.reverse],
                                weights=[2, 5, 2, 3, 2])[0]
            label, run, faults, on_ok = maker(rng, app, model)
            if len(faults) > 1:
                continue
            steps += 1
            if rng.random() < 0.5:
                clock.advance(rng.choice([1, 60]))
            outcome, result = call(run)
            expected = faults[0] if faults else "ok"
            self.assertEqual(outcome, expected, f"step {steps}: {label}")
            if outcome == "ok":
                on_ok(result)
            seen[f"{label} {outcome}"] += 1
            self.compare(app, model, steps)
        for key in ("deposit ok", "deposit invalid_amount", "pay ok", "pay insufficient_funds", "pay invalid_amount",
                    "pay invalid_note", "pay same_user", "pay unknown_user", "request ok", "accept ok", "decline ok",
                    "accept insufficient_funds", "accept not_allowed", "accept not_pending", "accept not_found",
                    "reverse ok", "reverse not_allowed", "reverse already_reversed", "reverse insufficient_funds"):
            self.assertGreaterEqual(seen[key], 3, f"the run did not exercise '{key}' enough: {dict(seen)}")

    def compare(self, app, model, step):
        for user in USERS:
            with case(step=step, user=user):
                assert_money(self, app.balance(user), str(model.balance[user]))
                got = [(e.kind, str(e.amount), e.counterparty, None if e.kind == "reversal" else e.note, e.payment_id)
                       for e in app.history(user)]
                self.assertEqual(got, model.history[user][::-1])

    # Each maker returns (label, run, faults, on_ok). `faults` lists every rule the operation breaks.

    def deposit(self, rng, app, model):
        user = rng.choice(USERS)
        if rng.random() < 0.15:
            amount, value = rng.choice(BAD_AMOUNTS), None
        else:
            amount, value = valid_amount(rng, Decimal("2000.00"))
        faults = [] if value is not None else ["invalid_amount"]
        return ("deposit", lambda: app.deposit(user, amount), faults,
                lambda _: model.add(user, "deposit", value, None, None, None))

    def pay(self, rng, app, model):
        sender = rng.choice(USERS)
        recipient = rng.choice([user for user in USERS if user != sender])
        roll = rng.random()
        if roll < 0.05:
            recipient = sender
        elif roll < 0.1:
            recipient = "quinn"
        note = rng.choice(NOTES) if rng.random() > 0.05 else "x" * 101
        have = model.balance[sender]
        roll = rng.random()
        if recipient == sender or recipient == "quinn":
            amount, value = valid_amount(rng, min(have, MAX))  # one broken rule at a time
        elif roll < 0.1:
            amount, value = rng.choice(BAD_AMOUNTS), None
        elif roll < 0.3 and Decimal("0.01") <= have <= MAX:
            amount, value = f"{have:.2f}", have
        elif roll < 0.45 and have + Decimal("5.00") <= MAX:
            value = have + Decimal(rng.randint(1, 500)).scaleb(-2)
            amount = f"{value:.2f}"
        else:
            amount, value = valid_amount(rng, min(have, MAX))
        faults = []
        if value is None:
            faults.append("invalid_amount")
        if note is not None and len(note) > 100:
            faults.append("invalid_note")
        if recipient not in model.balance:
            faults.append("unknown_user")
        if recipient == sender:
            faults.append("same_user")
        if value is not None and have < value:
            faults.append("insufficient_funds")

        def on_ok(payment_id):
            model.move(sender, recipient, value, "payment", note, payment_id)
            model.payments.append([payment_id, sender, recipient, value, False])

        return "pay", lambda: app.pay(sender, recipient, amount, note=note), faults, on_ok

    def request(self, rng, app, model):
        requester = rng.choice(USERS)
        payer = requester if rng.random() < 0.05 else rng.choice([user for user in USERS if user != requester])
        if rng.random() < 0.08:
            amount, value = rng.choice(BAD_AMOUNTS), None
        else:
            amount, value = valid_amount(rng, Decimal("300.00"))
        note = rng.choice(NOTES)
        faults = []
        if value is None:
            faults.append("invalid_amount")
        if payer == requester:
            faults.append("same_user")
        return ("request", lambda: app.request_payment(requester, payer, amount, note=note), faults,
                lambda request_id: model.requests.append([request_id, requester, payer, value, note, "pending"]))

    def respond(self, rng, app, model):
        found = rng.choice(model.requests) if model.requests and rng.random() < 0.95 else None
        request_id = found[0] if found else "no-such-request"
        user = found[2] if found and rng.random() < 0.75 else rng.choice(USERS + ("quinn",))
        accept = rng.random() < 0.7
        faults = []
        if found is None:
            faults.append("not_found")
        else:
            if user != found[2]:
                faults.append("not_allowed")
            if found[5] != "pending":
                faults.append("not_pending")
            if accept and model.balance[found[2]] < found[3]:
                faults.append("insufficient_funds")

        def on_ok(result):
            if accept:
                self.assertIsInstance(result, str, "an accepted request returns the new payment id")
                model.move(found[2], found[1], found[3], "payment", found[4], result)
                model.payments.append([result, found[2], found[1], found[3], False])
                found[5] = "accepted"
            else:
                self.assertIsNone(result, "a declined request returns None")
                found[5] = "declined"

        label = "accept" if accept else "decline"
        return label, lambda: app.respond(request_id, user, accept), faults, on_ok

    def reverse(self, rng, app, model):
        found = rng.choice(model.payments) if model.payments and rng.random() < 0.95 else None
        payment_id = found[0] if found else "no-such-payment"
        user = found[2] if found and rng.random() < 0.7 else rng.choice(USERS + ("quinn",))
        faults = []
        if found is None:
            faults.append("not_found")
        else:
            if user != found[2]:
                faults.append("not_allowed")
            if found[4]:
                faults.append("already_reversed")
            if model.balance[found[2]] < found[3]:
                faults.append("insufficient_funds")

        def on_ok(_):
            model.move(found[2], found[1], found[3], "reversal", None, payment_id)
            found[4] = True

        return "reverse", lambda: app.reverse(payment_id, user), faults, on_ok


if __name__ == "__main__":
    unittest.main()
