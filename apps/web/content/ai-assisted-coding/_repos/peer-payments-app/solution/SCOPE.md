# Scope

Agreed with the interviewer in the first 10 minutes, before any code.

## In scope

- Users with an id such as `noor`. A new user has 0.00.
- Deposits from the user's bank (no public route: the bank integration calls the app directly).
- Payments to another user with an optional note. No overdrafts.
- Balance, and history newest first.
- Part 3: a service layer, `handle(request) -> response`, with `POST /payments`, `GET /balance`, `GET /history`.
- Part 4: payment requests (accept or decline) and reversals by the recipient.

## Out of scope

- Real HTTP, sign-in, persistence, currencies, fees, limits per day, friends and feeds.
- Cancelling a request, partial reversals, reversals by support staff.

## Money

- Type in code: `Decimal`, end to end. Never `float`, not even for a moment.
- Smallest unit: one cent. Every amount has exactly two decimal places.
- What a valid amount looks like: more than 0, at most 10,000.00, at most two decimal places. `"12.505"` is
  refused, never rounded.
- How an amount travels in a request: as a string, `"12.50"`. A JSON number is refused.

## Invariants: what must always be true

1. No balance is ever below 0.00.
2. Every balance equals the sum of the amounts in that user's history.
3. A payment is two entries with the same payment id, written together or not at all.
4. History is append-only. A reversal adds two entries; it never edits or deletes one.
5. The sum of all balances equals the sum of all deposits.
6. One request with one idempotency key moves money at most once.
7. A refused operation changes nothing.

## Refusals: what is refused, and its code

| Situation | Code |
| --- | --- |
| Amount not a positive whole number of cents up to 10,000.00, or not text or `Decimal` | `invalid_amount` |
| Note longer than 100 characters, or not text | `invalid_note` |
| User id never created | `unknown_user` |
| Creating a user twice | `duplicate_user` |
| Paying or requesting from yourself | `same_user` |
| Not enough money | `insufficient_funds` |
| Unknown request or payment id | `not_found` |
| Answering someone else's request; reversing a payment you did not receive | `not_allowed` |
| Answering a request twice | `not_pending` |
| Reversing a payment twice | `already_reversed` |

## Layers: what lives where

- Domain (the rules): `money.py` (amounts and notes), `app.py` (`PaymentsApp`: every rule, one lock).
- Service (requests and responses): `service.py` (routes, status codes, the signed-in user, idempotency keys).
- Storage (where state lives, and what guards it): `store.py`, in memory, append-only entries plus a running
  balance; guarded by the app's lock, so the store itself takes no locks.

## Questions I asked, and the answers

- Is `"12.505"` rounded or refused? Refused.
- Can a balance reach exactly zero? Yes; it can never go below.
- Newest first when two entries share a time? Order of happening: the later one first.
- Who may reverse a payment? Only its recipient, once, while the money is still there.
- What if a payer accepts a request without the money? Refused, and the request stays pending.
- Do two users' idempotency keys collide? No: a key belongs to one user.
- What if a retry arrives while the first attempt is still running? I answer 409 `request_in_progress`.
- Is a refused request remembered under its key? I chose yes: the retry gets the same refusal, so a client
  never sees two different answers to one request. A new attempt needs a new key.
