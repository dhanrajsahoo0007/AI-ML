"""Fernpay: a small peer-to-peer payments app.

The interviewer asked for the entry points below. `PaymentError` is written; the two classes are stubs. Build
the app in whatever modules you like inside this package, and keep these names importable from `fernpay`.
"""
from fernpay.clock import FixedClock, SystemClock

__all__ = ["FixedClock", "PaymentError", "PaymentsApp", "PaymentsService", "SystemClock"]


class PaymentError(Exception):
    """Raised whenever the app refuses an operation. `code` says why, for example "insufficient_funds"."""

    def __init__(self, code: str, message: str = ""):
        super().__init__(message or code)
        self.code = code


class PaymentsApp:
    """The core: users, balances, payments and history (part 2), then requests and reversals (part 4)."""

    def __init__(self, clock=None):
        raise NotImplementedError("part 2: build the core")


class PaymentsService:
    """The service layer (part 3): handle(request) returns a response."""

    def __init__(self, app):
        raise NotImplementedError("part 3: build the service")
