# Fernpay: build a peer-to-peer payments app

## The brief

> "Let's build something like a small peer-to-peer payments app. Start with users, balances and paying each
> other. There's no code yet apart from a clock, so set it up however you like. Before you write anything, tell
> me what you're going to build and what you're leaving out."

That is all the interviewer says at the start. The rest arrives part by part.

## The round, in four parts

Do the parts in order. Each part must keep the earlier parts working.

1. **Agree the scope (10 minutes).** Fill in `SCOPE.md` with the interviewer: what is in, what is out, the money
   type, and the invariants (the things that must always be true). No code yet.
2. **The core (15 minutes).** "Users, deposits, paying another user with an optional note, no overdrafts, a
   balance, and a history with the newest first. It's money, so be exact. Check everything before you change
   anything, and a payment and its history go in together or not at all."
3. **The service (12 minutes).** "Put a small service in front of it. I don't need a real HTTP server: something
   that takes a request and returns a response is enough. The sender is whoever is signed in. Phones retry when a
   request times out, and a retry must never pay twice. And two payments from one person can arrive at the same
   moment."
4. **Requests and reversals (13 minutes).** "People want to ask a friend for money, and the friend accepts or
   declines. And support keeps hearing 'I paid the wrong person': let whoever received a payment send it back,
   without rewriting history. I want to be able to explain every balance from its history alone."

The last 10 minutes are for running the grader suite, fixing what it finds and walking the interviewer through
your code.

## What is here

| File | What it is |
| --- | --- |
| `SCOPE.md` | The scope template for part 1 |
| `fernpay/__init__.py` | The entry points the interviewer asked for, as stubs, and `PaymentError` |
| `fernpay/clock.py` | `SystemClock` and `FixedClock`. Done |
| `tests/test_examples.py` | Three example tests that show the style and the entry points. Not a spec |
| `checks/` | The grader suite. Run it only at the end |

Add modules inside `fernpay/` as you see fit. Keep the entry points importable from `fernpay`.

## Running it

From this folder (Python 3.10 or newer, standard library only):

```
python3 -m unittest discover -s tests -t .
```

The example tests fail until parts 2 and 3 exist. Write your own tests next to them as you go, and be ready to
say what each one proves.

`checks/` is the grader suite. Run it only when you are done, the way a reviewer would:

```
python3 -m unittest discover -s checks -t .
```

## Rules of the round

- 60 minutes.
- You may use any AI assistant you like. You must be able to explain every line you submit, and why it is shaped
  the way it is.
- Agree the scope before you ask the AI for code.
- Keep the entry points below.

## Interface the grader relies on

The interviewer asked for these entry points. `checks/` uses these names only, imported from the package:
`from fernpay import PaymentsApp, PaymentsService, PaymentError`. How you arrange the code inside `fernpay/` is up
to you.

**`PaymentsApp(clock=None)`** is the core. `clock` is any object whose `now()` returns an aware `datetime`; with
no clock the app uses `fernpay.clock.SystemClock`. The app may be called from many threads at once.

| Method | What it does | Returns |
| --- | --- | --- |
| `create_user(user_id)` | Adds a user with a balance of 0.00 | Nothing the grader uses |
| `deposit(user_id, amount)` | Adds money from the user's bank | Nothing the grader uses |
| `pay(sender, recipient, amount, note=None)` | Moves money from `sender` to `recipient` | The payment id, a `str` |
| `balance(user_id)` | | A `Decimal` with exactly two decimal places |
| `history(user_id)` | | A `list` of entries, newest first |
| `request_payment(requester, payer, amount, note=None)` | Part 4. Asks `payer` for money | The request id, a `str` |
| `respond(request_id, user_id, accept)` | Part 4. The payer accepts (`True`) or declines (`False`) | The new payment id if accepted, else `None` |
| `reverse(payment_id, user_id)` | Part 4. The recipient sends a payment back | Nothing the grader uses |

User ids are strings such as `"noor"`. An amount is passed as a string such as `"12.50"`, or as a `Decimal`.

Each history entry has these attributes:

- `kind`: `"deposit"`, `"payment"` or `"reversal"`.
- `amount`: a `Decimal` with two decimal places, signed: positive for money in, negative for money out.
- `counterparty`: the other user's id, or `None` for a deposit.
- `note`: the payment's note, or `None`.
- `payment_id`: the payment the entry belongs to (for a reversal, the payment it reverses), or `None` for a
  deposit.
- `at`: when it happened, from the app's clock, as an aware `datetime` in UTC.

**`PaymentError(code, message="")`** is already written in `fernpay/__init__.py`. Every refusal raises it, and
`.code` says why: `invalid_amount`, `invalid_note`, `duplicate_user`, `unknown_user`, `same_user`,
`insufficient_funds`, and in part 4 `not_found`, `not_allowed`, `not_pending`, `already_reversed`.

**`PaymentsService(app)`** is the service layer (part 3), with one method, `handle(request) -> response`. A request
is a dict:

```python
{
    "method": "POST",
    "path": "/payments",
    "context": {"user": "noor"},                  # set by the gateway after sign-in
    "headers": {"Idempotency-Key": "c41f-07"},    # optional
    "body": {"to": "tomas", "amount": "12.50", "note": "ramen"},
}
```

A response is a dict `{"status": <int>, "body": <dict>}`. The routes:

| Route | Request body | Success |
| --- | --- | --- |
| `POST /payments` | `to`, `amount` (a string), optional `note` | 201, `{"id", "from", "to", "amount", "note"}` |
| `GET /balance` | none | 200, `{"user", "balance"}` |
| `GET /history` | none | 200, `{"user", "entries"}`: entries newest first, with the fields above |

In a response, amounts are strings with two decimal places (`"12.50"`, `"-12.50"`) and `at` is ISO 8601 text.
Part 4 is graded through `PaymentsApp`; it needs no routes. Any other method and path gets 404 `not_found`.

An error response is `{"status": <int>, "body": {"error": <code>, "message": <text>}}`. `handle` never raises for
a bad request.

| Status | `error` |
| --- | --- |
| 400 | `invalid_request` (the body is not an object, or `to` or `amount` is missing), `invalid_amount`, `invalid_note`, `same_user` |
| 401 | `unauthenticated` |
| 404 | `unknown_user`, `not_found` |
| 409 | `insufficient_funds`, `idempotency_conflict`, `request_in_progress` |

**Given and done:** `fernpay.clock.SystemClock()` with `now()`, and `fernpay.clock.FixedClock(start)` with `now()`
and `advance(seconds=0, minutes=0)`.

`fernpay/` may import only the standard library and `fernpay`. Everything else is yours to decide: the modules,
the classes, how you store things, how you lock, what ids look like.

## Answers to the questions you should ask

In a live round you would ask the interviewer. Write your own questions down first, then read this table. The
grader suite assumes these answers.

| Question | Answer |
| --- | --- |
| What is a valid amount? | More than 0, at most 10,000.00 per deposit, payment or request, with at most two decimal places. It arrives as text, digits with an optional decimal point (`"12"`, `"12.5"`, `"12.50"`), or as a `Decimal`. Anything else is `invalid_amount`: `"-5"`, `"1e3"`, `" 12"`, `"NaN"`, `None`. |
| What about `"12.505"`? | Refused with `invalid_amount`, never rounded. Nobody can hold half a cent. |
| And a float, such as `12.5`? | Refused with `invalid_amount`, in the app and in a request body, even when it looks exact. Amounts travel as strings. |
| How do amounts come back? | As `Decimal` with exactly two places: `Decimal("12.50")`, `Decimal("0.00")`. In the service, as strings with two places. |
| How long can a note be? | Optional text, at most 100 characters. Longer, or not text, is `invalid_note`. |
| Can someone pay themselves? | No: `same_user`. The same goes for requesting money from yourself. |
| A user id that was never created? | `unknown_user`, for every method that takes a user id, except `respond` and `reverse`, which say `not_allowed`. Creating a user twice is `duplicate_user`. |
| Can a balance go below zero? | Never. Paying exactly the whole balance is fine. |
| When something is refused, what changes? | Nothing: no balance, no history entry, no request, no reversal. |
| What if something fails part-way, for example the clock raises? | The call raises and leaves nothing behind: no half payment, no request marked accepted without its payment, no payment marked reversed without its entries. The next call works. |
| Newest first: what if two entries share a time? | The one that happened later comes first. `FixedClock` stands still until you move it, so ties are normal. |
| Who is the sender in the service? | Always `context["user"]`. A `from` field in the body never picks the sender: ignore it or refuse the request with 400. No signed-in user is 401 `unauthenticated`. |
| How does a phone retry safely? | It sends the same `Idempotency-Key` header again. A key belongs to one signed-in user: two users may use the same key. Same user, same key, same request: the first response again, and nothing new happens. Same key with a different request: 409 `idempotency_conflict`. No key: every request is new, even an identical one. |
| What if the retry arrives while the first attempt is still running? | Either wait for the first and return its response, or answer 409 `request_in_progress`. Never run it twice. |
| Are header names case-sensitive? | No, as in HTTP: `idempotency-key` is the same header. |
| Is a refused request remembered under its key? | Your call. The grader does not test it. Say what you chose and why. |
| Who can answer a payment request? | Only the payer it was sent to. Anyone else gets `not_allowed`. An unknown request id is `not_found`. Once it is accepted or declined, another answer is `not_pending`. |
| Accepting without enough money? | `insufficient_funds`, and the request stays pending, so the payer can top up and accept later. |
| What does accepting create? | An ordinary payment from the payer to the requester, with the request's note. It can be reversed like any payment. Until then the request moves no money and adds nothing to anyone's history. |
| Who can reverse a payment? | Only its recipient, once (`already_reversed` after that), for the full amount, and only while the money is still there (`insufficient_funds` if not). Anyone else gets `not_allowed`. An unknown payment id is `not_found`. |
| What does a reversal change? | It moves the money back and adds one `reversal` entry to each user's history. The payment's own entries stay exactly as they were. |
| How do I audit a balance? | A balance always equals the sum of the amounts in that user's history. |
| Cancelling a request, partial reversals, fees, currencies, saving to disk? | Out of scope. In memory is fine. |
