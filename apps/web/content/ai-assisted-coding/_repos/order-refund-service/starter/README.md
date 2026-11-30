# Kettlecart order support: refunds

## The brief

> Kettlecart delivers food from local restaurants. When an order goes wrong, the customer opens a ticket and
> order-support decides what to do with it: refund, close, or escalate to an agent. Refunds are paid by a
> separate payments service, which owns the money. You are joining the team that owns order-support.
>
> This repo is a cut-down copy of both services. They run in one process and talk over a fake HTTP network, so
> a test can make payments slow, lose a response or crash the support worker.
>
> You have 60 minutes, your own editor and your own AI assistant. Talk me through what you are doing. I care
> more about how you find things out and how you check the AI's work than about finishing every part.

## The task, in four parts

Do the parts in order. Each part must keep the earlier parts working.

1. **Refunded twice** (about 15 minutes). Support escalated ticket SUP-2291 (`docs/incident-SUP-2291.md`):
   some customers were refunded twice for one order. Payments says it did what it was asked. Trace one refund
   through both services, find the cause, fix it, and leave a test that fails without your fix.
2. **Decision rules** (about 12 minutes). The resolver's rules in `kettle/decisions.py` are version 1. Support
   works from a newer policy now. Make the resolver follow it: refund, close or escalate for orders that were
   late, had missing or wrong items, or never arrived, taking the customer's history into account. A support
   lead must be able to read the rules and see which one decided a ticket.
3. **Partial refunds** (about 13 minutes). Some rules pay back part of an order: a percentage, or specific
   items. Today the workflow can only refund in full. Add partial refunds, with exact money. However many
   refunds an order gets, the total must never exceed what the customer paid. Payments owns the money, so that
   rule must hold inside payments too, even when a caller asks for too much.
4. **Safe to retry, end to end** (about 12 minutes). Give a refund explicit states. If the support worker
   crashes at any point after it decides to refund, or payments stops answering, `SupportService.resume()` must
   finish the job without paying twice. The worker calls `resume()` when it starts and every few minutes after.
   A refund whose outcome is still unknown after the retries goes to an agent (escalate). It is never dropped,
   and the ticket is never closed on it.

## How it fits together

- `SupportService.handle_ticket(ticket)` builds the facts (the order, the customer, what the customer reports),
  runs the rules, works out the amount and asks payments for the refund.
- Support reaches payments only over HTTP: `kettle/payments_client.py` calls `kettle/net.py`, which calls
  `kettle/payments.py`. The client waits 2 seconds for an answer and makes at most 3 attempts, 0.5 and then
  1 second apart.
- Each service keeps its state in its own `Database` (`kettle/storage.py`). When the support worker crashes,
  its database survives and everything it held only in memory is gone.
- Both services write to one event log, `system.events`. `python3 -m kettle.system` replays SUP-2291 on the
  fake network and prints the log.

**The payments API** (`kettle/payments.py`, host `"payments"`)

| Call | Answers |
| --- | --- |
| `POST /refunds` with header `Idempotency-Key` and body `payment_id`, `order_id`, `amount` (a string such as `"12.30"`), `reference` | 201 refund created. 200 payments already made a refund for this key and body; the answer is that refund. 400 `missing_idempotency_key` or `bad_amount`. 404 `charge_not_found`. 409 `key_reused` (same key, different body). 422 `exceeds_refundable` (the amount is larger than the charge). |
| `GET /charges/<payment_id>` | 200 with the charge's `amount`, `refunded` and `refundable` |
| `GET /refunds?order_id=<order_id>` | 200 with every refund for the order, oldest first, each with its `reference` |
| any call | 503 `unavailable`: payments did not handle it. 500: something broke while payments was handling it. |

**The fake network** (`kettle/net.py`). A test injects faults with
`system.network.inject(host, fault, method=None, path=None, times=1)`:

| Fault | What happens |
| --- | --- |
| `timeout_before` | The request never arrives. The caller waits out its timeout, then gets `Timeout`. |
| `timeout_after` | Payments handles the request and commits. The response is lost; the caller gets `Timeout`. |
| `crash_before` | The calling process dies before the request leaves (`ProcessCrash`). |
| `crash_after` | Payments handles the request. The caller dies before it reads the answer (`ProcessCrash`). |
| `unavailable` | Payments answers 503 without handling the request. |
| `error_after` | Payments handles the request, then answers 500. |

`ProcessCrash` stands for the worker dying. It is a `BaseException` so that ordinary error handling does not
catch it; never catch it yourself. After one, a test calls `system.restart_support()` and then
`system.support.resume()`.

## Layout

| File | What it is |
| --- | --- |
| `kettle/support.py` | Order-support: `Ticket`, `TicketResult`, `SupportService` (`handle_ticket`, `facts`, `refund_status`, `resume`) |
| `kettle/decisions.py` | `Facts`, `Decision`, `RefundPlan` and `decide`: the resolver's rules (version 1) |
| `kettle/workflow.py` | `RefundWorkflow`: works out the amount, asks payments, records the result |
| `kettle/payments_client.py` | Order-support's HTTP client for payments |
| `kettle/payments.py` | The payments service: charges, refunds, idempotency keys, its own ledger |
| `kettle/net.py` | The fake HTTP network with fault injection |
| `kettle/orders.py` | Orders and customers as order-support reads them |
| `kettle/storage.py` | `Database` and `Table` (durable rows) and `EventLog` |
| `kettle/money.py` | `Decimal` money helpers |
| `kettle/clock.py` | `FakeClock`: tests never sleep |
| `kettle/system.py` | `build_system()`: wires it all together; the SUP-2291 replay |
| `data/orders.json` | Sample orders and customers |
| `docs/support-policy.md` | The policy support agents follow |
| `docs/incident-SUP-2291.md` | The ticket for part 1 |
| `tests/` | The tests the team has. Thin on purpose |
| `checks/` | The grader suite. Run it only at the end |

## Running it

From this folder, Python 3.10 or newer, standard library only:

```
python3 -m unittest discover -s tests -t .
python3 -m kettle.system
```

The tests in `tests/` are the team's. Some fail today. They are thin on purpose: write your own as you go, and
be ready to say what each one proves.

`checks/` is the grader suite. Run it only when you are done, the way a reviewer would:

```
python3 -m unittest discover -s checks -t .
```

## Rules of the round

- 60 minutes.
- Any AI assistant. You must be able to explain every line you submit and why it is shaped that way.
- Read before you prompt. Say what you expect to find before you ask the AI to find it.
- Standard library only: `kettle/` imports nothing but the standard library and `kettle`.
- Keep the names under "Interface the grader relies on".

## Interface the grader relies on

`checks/` drives the system only through these names. Keep each one's name and meaning. Everything else is yours
to change: every underscore name, `RefundRequest`, `RefundPlan`, `RefundWorkflow`, `PaymentsClient`, the tables
in support's database, and where the retry loop lives.

- `kettle.system.build_system(orders=None, customers=None)` returns a fresh `System`. `orders` and `customers`
  are lists of dicts in the shape of `data/orders.json`; when left out, that file is loaded. Payments starts with
  one charge per order, for the order's `paid` amount.
- `System` fields `clock`, `events`, `network`, `payments` and `support`. `System.restart_support()` replaces
  `support` with a new `SupportService` over the same support database, the way a restarted worker starts.
  `events.lines()` is used only to print the event log when a check fails.
- `kettle.clock.FakeClock`: `now()`, `advance(seconds)`.
- `kettle.net.FakeNetwork`: `request(host, method, url, body=None, headers=None, timeout=2.0)` returning a
  `Response` with `status` and `body`; `inject(...)` and `clear_faults()`; the six fault names above.
- `kettle.net.ProcessCrash` and `kettle.net.Timeout`.
- Payments over HTTP: the three calls in the table above, the `Idempotency-Key` header, and the error code
  `exceeds_refundable`.
- `kettle.payments.PaymentsService.refunds_for(order_id)`: payments' ledger for one order, a list of dicts with
  `refund_id`, `amount` (a `Decimal`) and `reference`.
- `kettle.support.Ticket(ticket_id, order_id, never_arrived=False, missing={}, wrong={})`. `missing` and `wrong`
  map a sku to a quantity.
- `SupportService.handle_ticket(ticket)` returns a `TicketResult` with `ticket_id`, `action` (`"refund"`,
  `"close"` or `"escalate"`), `rule`, `reason`, `amount` (a `Decimal`, for refunds) and `refund_id` (payments'
  refund id, for refunds).
- `SupportService.facts(ticket)` returns a `kettle.decisions.Facts`.
- `SupportService.refund_status(ticket_id)` returns `None` (this ticket has no refund), `"pending"`,
  `"succeeded"`, `"declined"` or `"unknown"`.
- `SupportService.resume()` finishes every refund a crash or a timeout left open. Its return value is not checked.
- `kettle.decisions.Facts` with the fields it has now, and `kettle.decisions.decide(facts)` returning an object
  with `action` and `rule`.
- Rule ids are the ids in `docs/support-policy.md`.
- Reasons the checks compare: `fully_refunded`, `refund_unknown`.

## Answers to the questions you should ask

In a live round you would ask the interviewer. Write your own questions down first, then read this table. The
grader suite assumes these answers.

| Question | Answer |
| --- | --- |
| Can one ticket lead to more than one refund? | No. One ticket, at most one refund. A second problem on the same order is a second ticket. |
| The support tool sends the same ticket twice (a retry, a double click). What then? | The same answer both times, and at most one refund. |
| Does a 200 from `POST /refunds` mean the refund happened? | Yes. Payments is replaying the refund it already made for that key. |
| Several policy rules apply to one ticket. Which wins? | The first in the policy's order. One rule decides; rules are never combined. |
| Lateness: measured from which time, and how rounded? | From `promised_at`, the time shown at checkout, never the live `eta`. Whole minutes, rounded down: 44 minutes 59 seconds late is 44. |
| How is money rounded? | Work out the exact amount, then round once, at the end, to the cent, half up. |
| What did the customer pay? | The charge: food plus delivery fee, service fee and tip, minus any promo (`Order.paid`). Agents can also refund from the payments console, so count every refund payments has for the order. |
| The rule's amount is more than what is left to refund. | Refund what is left. If nothing is left, close the ticket with reason `fully_refunded`. |
| Payments times out, or answers 500. Did the refund fail? | You do not know: it may have been made. Retry with the same key. Still unknown after the last attempt: escalate with reason `refund_unknown` and let `resume()` settle it later. |
| How long does payments remember an idempotency key? | 24 hours (see `kettle/payments.py`). `resume()` can run days later, for example after the worker was down over a weekend. |
| The worker dies after deciding to refund but before payments hears about it. | `resume()` must still pay that refund, once. |
| Should `resume()` look again at refunds that succeeded or were declined? | No. Those are final. |
| Attempts and timeouts? | Keep what the client does today: 3 attempts, a 2-second timeout, 0.5 and then 1 second between attempts. |
| Can two support workers run at once? | Not in this round: one worker. It is a good follow-up. |
