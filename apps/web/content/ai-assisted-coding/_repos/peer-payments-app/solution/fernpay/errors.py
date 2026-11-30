"""Refusals. Every refusal raises PaymentError, with a short code that says why."""

INVALID_AMOUNT = "invalid_amount"
INVALID_NOTE = "invalid_note"
DUPLICATE_USER = "duplicate_user"
UNKNOWN_USER = "unknown_user"
SAME_USER = "same_user"
INSUFFICIENT_FUNDS = "insufficient_funds"
NOT_FOUND = "not_found"
NOT_ALLOWED = "not_allowed"
NOT_PENDING = "not_pending"
ALREADY_REVERSED = "already_reversed"


class PaymentError(Exception):
    """Raised whenever the app refuses an operation. `code` says why, for example "insufficient_funds"."""

    def __init__(self, code: str, message: str = ""):
        super().__init__(message or code)
        self.code = code
