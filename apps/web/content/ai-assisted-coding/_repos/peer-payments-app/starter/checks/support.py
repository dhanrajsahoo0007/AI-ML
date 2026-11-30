"""Helpers for the grader checks. They use only the names the README lists, and clocks of their own, so a
correct app with any internal design loads and passes."""
import threading
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from fernpay import PaymentError, PaymentsApp

START = datetime(2026, 5, 4, 8, 30, tzinfo=timezone.utc)


class StillClock:
    """Stands still until advance() is called."""

    def __init__(self, start=START):
        self._now = start
        self._guard = threading.Lock()

    def now(self):
        with self._guard:
            return self._now

    def advance(self, seconds=0):
        with self._guard:
            self._now += timedelta(seconds=seconds)
            return self._now


class GateClock(StillClock):
    """After hold_next_call(), the next now() waits until release(), for 2 seconds at most. It never calls back
    into the app: it only makes the calling thread wait, so a test can run a second operation meanwhile."""

    def __init__(self, start=START):
        super().__init__(start)
        self._armed = False
        self.holding = threading.Event()
        self._released = threading.Event()

    def hold_next_call(self):
        self.holding.clear()
        self._released.clear()
        with self._guard:
            self._armed = True

    def release(self):
        with self._guard:
            self._armed = False
        self._released.set()

    def now(self):
        with self._guard:
            hold, self._armed = self._armed, False
        if hold:
            self.holding.set()
            self._released.wait(timeout=2.0)
        return super().now()


class FlakyClock(StillClock):
    """After fail_next_call(), the next now() raises, like a dependency failing part-way through an operation."""

    def __init__(self, start=START):
        super().__init__(start)
        self._fail = False

    def fail_next_call(self, fail=True):
        with self._guard:
            self._fail = fail

    def now(self):
        with self._guard:
            fail, self._fail = self._fail, False
        if fail:
            raise RuntimeError("clock unavailable")
        return super().now()


def app_with(clock=None, **users):
    """A PaymentsApp with one user per keyword. A value is deposited: app_with(noor="50.00", tomas=None)."""
    app = PaymentsApp(clock=clock if clock is not None else StillClock())
    for user, amount in users.items():
        app.create_user(user)
        if amount:
            app.deposit(user, amount)
    return app


def assert_money(test, value, text):
    test.assertIsInstance(value, Decimal, f"expected a Decimal, got {type(value).__name__} {value!r}")
    test.assertEqual(str(value), text)


def assert_refused(test, code, fn, *args, **kwargs):
    with test.assertRaises(PaymentError) as caught:
        fn(*args, **kwargs)
    test.assertEqual(caught.exception.code, code, f"refused, but with the wrong code: {caught.exception}")


def rows(app, user):
    """A user's history as (kind, amount as text, counterparty), newest first."""
    return [(e.kind, str(e.amount), e.counterparty) for e in app.history(user)]


def snapshot(app, *users):
    """Everything the users can see: balances and full histories."""
    return {
        u: (app.balance(u), [(e.kind, e.amount, e.counterparty, e.note, e.payment_id, e.at) for e in app.history(u)])
        for u in users
    }


def assert_audited(test, app, *users):
    """Every balance equals the sum of the amounts in that user's history."""
    for user in users:
        total = sum((e.amount for e in app.history(user)), Decimal("0.00"))
        test.assertEqual(app.balance(user), total, f"{user}: balance {app.balance(user)}, history sums to {total}")


def call(fn):
    """Run fn() and describe the outcome: ("ok", value), (code, None) for a refusal, or ("crash: ...", None)."""
    try:
        return "ok", fn()
    except PaymentError as exc:
        return exc.code, None
    except Exception as exc:  # anything else is a bug in the app, reported as such
        return f"crash: {type(exc).__name__}: {exc}", None


def race(test, clock, first, second):
    """Start first() on a thread and hold it when it asks the clock for the time. Run second() on another thread
    meanwhile (a correct app may make it wait for first), then let first() go. Returns both outcomes. Every wait
    has a timeout, and a thread that never finishes fails the test."""
    out = {}
    clock.hold_next_call()
    one = threading.Thread(target=lambda: out.__setitem__("first", call(first)), daemon=True)
    one.start()
    clock.holding.wait(timeout=0.5)
    two = threading.Thread(target=lambda: out.__setitem__("second", call(second)), daemon=True)
    two.start()
    two.join(timeout=0.2)
    clock.release()
    one.join(timeout=2.0)
    two.join(timeout=2.0)
    if one.is_alive() or two.is_alive():
        test.fail("an operation did not finish within 2 seconds: is a lock never released?")
    return out["first"], out["second"]


def post(user, body, key=None, path="/payments"):
    request = {"method": "POST", "path": path, "context": {"user": user}, "headers": {}, "body": body}
    if key is not None:
        request["headers"]["Idempotency-Key"] = key
    return request


def get(user, path):
    return {"method": "GET", "path": path, "context": {"user": user}, "headers": {}, "body": None}


@contextmanager
def case(**labels):
    """Like TestCase.subTest, but a failure fails the test itself, so every test runner sees it."""
    try:
        yield
    except AssertionError as exc:
        raise AssertionError(f"{labels}: {exc}") from None
