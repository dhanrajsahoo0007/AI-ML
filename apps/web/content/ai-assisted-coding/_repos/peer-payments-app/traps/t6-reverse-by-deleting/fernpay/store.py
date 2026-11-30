"""In-memory storage. It records what happened and decides nothing: the rules and the lock are in app.py.
Entries are only ever appended; a balance is kept as the running sum of its user's entries."""
from fernpay.money import ZERO


class MemoryStore:
    def __init__(self):
        self._entries = {}      # user id -> list of Entry, oldest first
        self._balances = {}     # user id -> Decimal, always the sum of that user's entries
        self._payments = {}     # payment id -> Payment
        self._reversed = set()  # ids of payments that were reversed
        self._requests = {}     # request id -> PaymentRequest, latest state
        self._last_id = 0

    def next_id(self, prefix: str) -> str:
        self._last_id += 1
        return f"{prefix}-{self._last_id}"

    def add_user(self, user_id):
        self._entries[user_id] = []
        self._balances[user_id] = ZERO

    def has_user(self, user_id) -> bool:
        return user_id in self._entries

    def balance(self, user_id):
        return self._balances[user_id]

    def entries_newest_first(self, user_id) -> list:
        # Appended in the order things happened, so reversing gives newest first, ties included.
        return self._entries[user_id][::-1]

    def append(self, *entries):
        for entry in entries:
            self._entries[entry.user].append(entry)
            self._balances[entry.user] += entry.amount

    def remove_entries(self, payment_id):
        """Take a payment's entries out of every history and give the money back."""
        for user, entries in self._entries.items():
            for entry in [e for e in entries if e.payment_id == payment_id]:
                entries.remove(entry)
                self._balances[user] -= entry.amount

    def add_payment(self, payment):
        self._payments[payment.id] = payment

    def payment(self, payment_id):
        return self._payments.get(payment_id)

    def mark_reversed(self, payment_id):
        self._reversed.add(payment_id)

    def is_reversed(self, payment_id) -> bool:
        return payment_id in self._reversed

    def save_request(self, request):
        self._requests[request.id] = request

    def request(self, request_id):
        return self._requests.get(request_id)
