# Dossier: peer-payments-app

Everything in this repo is original: Fernpay, the users (noor, tomas, wren, kofi, ines), every amount, the API
shape, the error codes and every line of code. Only the theme and the shape of the round come from candidate
reports.

## 1. What the real round is reported to be

| Fact | Source | Reliability |
| --- | --- | --- |
| A Brex SWE onsite round (August 2026) builds a peer-to-peer payments app ("mini Venmo") with AI. Any AI tool is allowed, and Brex reimburses the tool | fintech-real-work.md item 1: a PracHub question page and a rejection write-up | Two candidate reports, pages opened; not official |
| The prompt is deliberately vague and there is no starter code. The candidate first agrees scope: create users, deposit, pay another user with an optional note, block overdrafts, show balance and history newest first | Same | Two reports |
| First part: an exact money type, validation before anything changes, and the payment and its history row updated together or not at all | Same | Two reports |
| Second part: wrap it as a small REST service. The sender comes from the request context, not the body. Atomic check-and-debit under concurrent payments. Idempotent retries. Every balance can be audited | Same | Two reports |
| Follow-ups: payment requests the recipient accepts or declines; a friends feed with visibility settings; reversing a wrong payment without editing history; explaining AI-written code | Same | Two reports |
| Reported traps: floats for money; two payments racing on one sender; a client retrying after a timeout; amounts with too many decimal places | Same | Two reports |
| Graders valued scoping before generating code, a clean split between domain, transport and storage, catching AI mistakes, and running tests often | Same | Two reports |
| Glassdoor snippets also mention "build something like Venmo" | Same | Search snippets only |
| Revolut live coding: a money transfer between accounts under concurrency, with discussion of performance and testing; one reviewer said Claude Code was allowed | fintech-real-work.md item 29 | Search snippets only, several |
| Coinbase SWE screen (July 2026): extend a banking interface with scheduled payments and account merges | fintech-real-work.md item 24 | One report, summary page opened |

We do not know the real wording, the real API, the real tests, how long each part was, whether the candidate had to
write the scope down, or any of Brex's names or numbers. The page must say "modelled on a round reported at Brex",
never "Brex asks this".

## 2. How blank-repo rounds are run and judged

| Signal | Source | Reliability | What it means in this repo |
| --- | --- | --- | --- |
| Canva runs ambiguous product-style builds that one prompt cannot solve (the official example is a control system for airport takeoffs and landings), with your own tools, and grades engineering problem-solving, technical depth and ownership, and AI collaboration effectiveness | formats.md (Canva); scenarios-first-pass.md item 23 | Official: Canva engineering blog, 11 Jun 2025 and 20 Oct 2025 | The brief is three sentences; the scope is yours to agree |
| Canva's October 2025 post names three failure modes: "AI Showcase", "Feature Marathon" and "Hands-Off" | formats.md (Canva) | Official, but our research holds the names only, not Canva's definitions | See the table below for how each name would show up here. That reading is ours |
| Shopify's AI pair-programming round is "bring your own everything": your own IDE and AI, screen share, an empty repo, a branch pushed at the end. One open-ended problem grows through follow-ups. Reported areas: workflow and decisions, extensibility, owning the architecture, readability, testing, communication. Candidates who let the AI write everything reportedly still passed if they directed it well and could explain it | formats.md (Shopify) | Candidate reports via Hello Interview; Shopify's own page covers employee AI use only | Same shape: empty package, your tools, a problem that grows part by part |
| In a Shopify rover round (December 2025, Claude Code) the spec was vague and verbal; the candidate planned, then implemented with tests. The AI claimed 80% coverage and the interviewer had the candidate run a real coverage report. Later parts added more rovers, then collision handling with AI disabled | scenarios-first-pass.md item 21 | One PracHub report, page opened; the problem has several PracHub titles | Never repeat the AI's claim about your tests: run them, and run a report |
| Brex graders valued scoping before generating code and a clean split between domain, transport and storage | fintech-real-work.md item 1 | Two reports | Part 1 is `SCOPE.md` before code; the reference has the three layers in separate modules |

Canva's three names, read against this round (our reading of the names, not Canva's definitions):

| Name | How it would look here | What the strong version does instead |
| --- | --- | --- |
| AI Showcase | Long prompts, tool tricks and generated files, while nobody decides the money type or the invariants | Ten minutes of `SCOPE.md`, then small prompts that name the file and the contract |
| Feature Marathon | Parts 2 to 4 shipped at speed with no test for the race, the retry or the 0.29 deposit | Fewer features, each with the test that proves its hard case |
| Hands-Off | The AI's code pasted in and accepted; the candidate cannot say why the lock is where it is | Reads every line that touches money or the lock, and explains `_move` and `_run_once` line by line |

A real coverage report with the standard library, from the folder with the code (the example tests alone cover 62%
of the reference `app.py` and 72% of `service.py`):

```
python3 -m trace --count --summary --missing --coverdir=.cover --module unittest discover -s tests -t .
```

Lines marked `>>>>>>` in `.cover/fernpay.app.cover` never ran.

## 3. What is ours

| Ours | Why |
| --- | --- |
| A starter with a README, `SCOPE.md`, a stub `__init__.py`, a 27-line `clock.py`, three example tests and the grader | The reported round has no starter code. The grader needs entry points, so the README names them as "the interviewer asked for these" and says nothing about the inside |
| Part 1 is a written `SCOPE.md` from a template: in, out, money type, invariants, refusals, layers, questions | Scoping first is reported and graded. A written page makes it reviewable; no check grades the prose |
| `handle(request) -> response` over a dict instead of a real HTTP server | Standard library and in-process. The transport is still its own layer, which is the reported point |
| An error code per refusal and a status table for the service | A contract-based grader needs them; real mobile clients need them too |
| A 10,000.00 cap per amount and a 100-character note | Product rules that make "validate before anything changes" concrete beyond the amount |
| Only the recipient can reverse a payment, once, while the money is still there | One defensible rule (a refund). A sender who could reverse could take money back after being paid |
| Accepting a request without the money keeps it pending | Forces the request's state change and its payment to succeed or fail together |
| Idempotency: keys per user; a different body is 409; a retry during the first attempt waits or gets 409 | Makes "retries are idempotent" testable in its three hard forms |
| One planted bug in the tiny given clock | Rewards reading the 27 lines that were handed over |
| A gate clock for scripted races, a flaky clock for all-or-nothing checks, and a 600-step model check | Grader design: deterministic races with real threads, and auditability over many operations |

## 4. The design in ten lines

1. `money.py`: `parse_amount` turns text matching `[0-9]+(\.[0-9]+)?` or a `Decimal` into a two-place `Decimal`, or
   refuses it. It never rounds and never accepts a float.
2. `models.py`: frozen `Entry`, `Payment` and `PaymentRequest`. An entry's amount is signed.
3. `store.py`: append-only entries per user, a running balance, payments, reversed ids, requests. No rules, no locks.
4. `app.py`: `PaymentsApp` validates input, then takes one re-entrant lock around its checks and writes.
5. `_move` is the only code that moves money: check funds, read the clock, write both entries. Nothing can fail after
   the first write.
6. History newest first is the append order reversed, not a sort by time: ties are normal.
7. `respond`: not found, not allowed, not pending, then `_move` (short of money keeps it pending), then accepted.
8. `reverse`: not found, not allowed, already reversed, then `_move` with the original payment id, then marked.
9. `service.py`: the sender is `context["user"]`; a status per code; `handle` never raises for a bad request.
10. Idempotency: a slot per (user, key), reserved under a lock before the work; the same request gets the first
    response, a different one 409, a retry during the first attempt 409 `request_in_progress`.

## 5. Each part's intent and minute budget

| Part | Minutes | Intent | What it tests in the candidate |
| --- | --- | --- | --- |
| 1. Agree the scope | 10 | Turn three vague sentences into a written scope | Asks about the money type, rounding, overdraft at exactly zero, who the sender is, retries; reads `clock.py` and the example tests |
| 2. The core | 15 | Exact money, validation first, atomic payment, ordered history | `Decimal` end to end; refuses `12.505`; checks the recipient before debiting; does not sort history by time |
| 3. The service | 12 | Transport over the core, retries, races | Sender from context; key per user; reserves the key before paying; the balance check inside the lock; writes the race test |
| 4. Requests and reversals | 13 | A small state machine and a compensating entry | Accept and pay together; reversal adds entries, never deletes; every balance equals its history |

Minute budget across 60: 10 + 15 + 12 + 13 on the parts, 10 for running `checks/`, fixing and walking the
interviewer through the code. The parts in `scenario.json` add to 50.

## 6. Planted bug

| Id | File:line | Bug | How a reader finds it and a paster does not |
| --- | --- | --- | --- |
| B1 | `fernpay/clock.py:10` | `SystemClock.now()` returns `datetime.utcnow()`, which is naive, under a docstring that promises an aware time in UTC and a confident comment ("already in UTC, so there is nothing to convert"). `timezone` is imported and never used | The file is 27 lines and the README calls it done. A reader sees `utcnow()` and the unused import. On Python 3.12 or newer, running anything with the default clock also prints a `DeprecationWarning` naming the fix. An AI handed only the brief keeps the clock as the default, and every entry it stamps is naive. The example tests use `FixedClock`, so nothing visible fails |

`checks.test_clock` fails on the starter with a real assertion. `checks.test_part2_core...test_with_no_clock_...`
is the check that catches B1 in a finished app that kept the given clock.

Where the comfortable reading of the brief is wrong, and what in the repo shows it:

| The brief says | The comfortable reading | What the repo shows |
| --- | --- | --- |
| "a history with the newest first" | Sort entries by timestamp, newest first | `FixedClock`'s docstring: it stands still, so many entries share one time. A stable sort by time puts ties oldest first. The order of happening is the only safe order |
| "paying another user" | A REST body `{"from", "to", "amount"}` | The README's request puts the sender in `context`, set by the gateway. The body never names the sender |
| "be exact" | `Decimal(amount)` on whatever arrives | A JSON number arrives in Python as a float, and `Decimal("12.505")` is exact but is not money. Refuse both |
| "a retry must never pay twice" | Remember each key and replay its response | Keys belong to a user, and a retry can arrive while the first attempt is still running. Reserve the key before paying |

## 7. Traps

Each trap is the reference solution with one mistake (`traps/<id>/fernpay/`). None is caught by the three example
tests: that is the lesson of a blank-repo round, where the given tests show the style and nothing more.

| Trap | Mistake | Caught by checks | Reported or ours |
| --- | --- | --- | --- |
| t1-float-cents | `Decimal(int(float(value) * 100)).scaleb(-2)` after validation | every cent (0.29, 0.57, 1.15, 4.35, 19.99); requests of 18.40; the model | Reported (floats for money); this form is ours |
| t2-check-outside-lock | `pay` checks funds and reads the clock outside the lock; only the writes are locked | two payments racing one sender; a reversal racing a payment | Reported (racing payments); this form is ours |
| t3-round-extra-decimals | `value.quantize(CENT, ROUND_HALF_UP)` instead of refusing | three-decimal amounts in the app, the service and requests; the model | Reported (too many decimal places) |
| t4-sender-from-body | `sender = body.get("from") or user` | a `from` field never picks the sender | Ours; the requirement is reported |
| t5-key-shared-across-users | slot keyed by `key`, not `(user, key)` | two users with one key; another user's key does not block a payment | Ours; idempotent retries are reported |
| t6-reverse-by-deleting | `reverse` removes the payment's entries and restores balances | the payment stays in history; a reversal of an accepted request; the model | Ours; the requirement is reported |

Reasoning and discovery:

- **t1** is what a model writes when it has heard "store money as integer cents" and reaches for `float()` to get
  there. Types and formats stay right; only some values lose a cent (`0.29 * 100` is `28.999...`). The example
  tests pass because 60.00, 12.50, 20.00 and 60.01 all survive. Found by grepping the diff for `float(` and by a
  test that deposits 0.29.
- **t2** looks thread-safe at a glance: there is a lock, and the comment says the writes must not interleave. The
  check and the debit are separated, so two payments both pass the check. Found by asking "what if the balance
  changes between the check and the debit?" and by the gate-clock race test. Single-threaded tests never see it.
- **t3** is "be forgiving with input". It passes every whole-cent test and turns `0.004` into a payment of 0.00.
  Found by asking "what about 12.505?" in part 1, and by testing it.
- **t4** usually arrives with a plausible reason (support tools). It turns any signed-in user into anyone. Found by
  reading the route: any line that reads the sender from the body is the bug, and the test sends a `from` field.
- **t5** follows from "clients send random UUIDs". A client may not, and an attacker will not. The second user
  gets the first user's payment back (a data leak) and their own payment never happens. Found by asking "whose key
  is it?" and testing two users with one key.
- **t6** passes the balance tests and even the audit test, because removing both entries keeps every balance equal
  to its history sum. It fails the one question that matters: what happened? Found by asserting the payment's own
  entries are still there after a reversal.

## 8. Design notes on the grader

- `checks/` has 65 tests, all plain asserts. No `subTest` (the repo checker does not count subtest failures);
  `checks.support.case` labels a loop iteration instead.
- The checks bring their own clocks (`StillClock`, `GateClock`, `FlakyClock`) and never use the candidate's
  `FixedClock`. A candidate who made `FixedClock` tick would otherwise hide the tie problem from the history checks.
- **Races** (`test_concurrency.py`): `race()` starts the first operation on a real thread. `GateClock` holds it when
  it asks for the time; a second thread runs the competing operation; after `join(timeout=0.2)` the first is let go.
  The clock only waits; it never calls back into the app. Every wait has a timeout, and a thread still alive after
  2 seconds fails the test with a message. Any correct design passes: a lock held while reading the clock makes the
  second operation wait; reading the clock before the lock lets the second finish first and the first fail. Both
  races ran 8 times in parallel on the solution (8 passes) and on t2 (8 failures).
- **All or nothing**: `FlakyClock` raises once, part-way through a payment, a deposit, an accept or a reversal, the
  way a database write can. The check accepts either outcome, nothing changed or all of it happened, and then
  requires the app to keep working.
- **The model** (`test_model.py`): 600 seeded operations (deposits, payments, requests, answers, reversals, with
  bad amounts, long notes, wrong users, short balances). An operation that breaks two rules at once is skipped, so
  the order in which an app checks its rules does not matter. After every step every balance and every history,
  newest first, is compared with a model written from the README. The clock stands still half the time. The run
  asserts it exercised each outcome at least 3 times (the reference sees 7 to 139 of each).
- **Contract proof**: in a temp copy, four private names were renamed (`_store`, `_move`, `_slots`,
  `_require_pair`): 65 of 65 checks passed. A structurally different implementation also passed 65 of 65 and the 3
  example tests: one module, balances summed from history on demand, uuid ids, a plain `Lock` taken after reading
  the clock, namedtuple entries, a service that serialises every request behind one lock (an in-flight retry waits
  and gets the first response) and refuses a body with `from`.
- **Starter**: 63 checks and 3 tests error with `NotImplementedError` from the stubs; `test_clock` fails on B1 with
  a real assertion; the `FixedClock` check passes. No import errors.
- The whole suite runs in about 0.7 seconds; the races cost 0.2 seconds each where a correct app makes the second
  operation wait.

## 9. Clarifying questions a strong candidate asks (and the answers the README assumes)

| Question | Assumed answer |
| --- | --- |
| What is the money type, and what is a valid amount? | `Decimal`; more than 0, at most 10,000.00, at most two places; text or `Decimal` |
| Is 12.505 rounded? Is a float accepted if it looks exact? | Refused, never rounded; a float is refused |
| Can a balance reach exactly zero? | Yes; it can never go below |
| What changes when something is refused? | Nothing |
| Newest first when two entries share a time? | The later one first |
| Who is the sender in the service? What about a `from` field? | Always the signed-in user; `from` is ignored or refused |
| Whose idempotency key is it? Same key, different body? A retry during the first attempt? | Per user; 409 `idempotency_conflict`; wait or 409 `request_in_progress` |
| Who answers a request? What if they are short of money? | Only the payer; `insufficient_funds` and it stays pending |
| Who can reverse a payment, and what does history show? | Only the recipient, once, with the money still there; two new reversal entries |
| How is a balance audited? | It equals the sum of its history |

## 10. What a strong candidate does by hand and what they delegate

By hand:

- Part 1, all of it: the money type, the invariants, the refusals, the layers, the questions. No prompt before
  `SCOPE.md` is agreed.
- Read `clock.py` and the three example tests (about 80 lines). Notice that `FixedClock` stands still and that
  `SystemClock` uses `utcnow()`.
- Decide where the lock and the idempotency slots live, and say why.
- Write the first failing tests before the first prompt: the 0.29 deposit, the one-cent overdraft, 12.505.
- Write or review line by line the race test and the two-users-one-key test. They are the tests an AI-written suite
  leaves out.
- Read every line that touches money, the lock or history. Grep the result for `float(`, `round(`,
  `quantize(`, `.get("from"`, `del ` and `.remove(`.

Delegate, with the file and the contract named:

- `parse_amount` from the written rules, then read it against them.
- The dataclasses, the route table and the status mapping from the README tables.
- Test scaffolding: request builders, a snapshot helper, the table of bad amounts.
- The request state machine once its rules are in `SCOPE.md`.
- A first draft of the model-based test, reviewed before it is trusted.

## 11. Follow-up questions with model answers

### Add a friends feed with visibility settings

- Friendships are their own records (requested, accepted). Each payment carries a visibility: public, friends or
  private.
- The feed is a read model built from payments, never from balances. It shows who paid whom and the note, never
  the amount.
- Visibility is decided per viewer at read time: a party always sees it; friends of either party see a friends
  payment; everyone sees a public one. Test it as a truth table of viewer against setting.
- Build the feed on read at first (recent payments of my friends); precompute per user only when reads get slow.
- Changing a payment to private must hide it everywhere, including feeds already built.

### Move it to a database: what does one payment's transaction look like?

- Tables: `users`, `entries` (amount `NUMERIC(12,2)`), `payments`, `balances` with `CHECK (amount >= 0)`,
  `idempotency` with primary key `(user_id, key)`, `reversals` with primary key `payment_id`.
- One transaction: insert the idempotency row (a unique violation means "read the saved response"); then
  `UPDATE balances SET amount = amount - :x WHERE user_id = :sender AND amount >= :x`; zero rows updated means
  insufficient funds, so roll back.
- Then credit the recipient, insert the payment and its two entries, store the response on the idempotency row,
  commit.
- The conditional update is the atomic check-and-debit: the row lock makes a second payment wait and re-check.
  With read-then-write code instead, use `SELECT ... FOR UPDATE` on both balance rows in a fixed order.
- Only `store.py` changes. That is the payoff of keeping storage out of the rules.

### What would double-entry bookkeeping change?

- Every movement becomes postings that sum to zero. A payment already is (minus and plus with one payment id).
- A deposit is not: money appears from nowhere. Add an outside account, for example `bank_clearing`, so a deposit
  is minus there and plus for the user.
- The global invariant becomes "all postings sum to zero"; a nightly job checks it.
- A reversal is a new transaction with opposite postings, linked to the original, as here.
- Fees later are a third posting to a revenue account; the sum is still zero.

### Add rate limiting and fraud checks

- Rate limits belong in the service layer: a token bucket per user, for example 10 payments a minute, answered with
  429 and a retry time. The injected clock makes it testable.
- Spending limits are money rules and belong in the domain: the sum of today's payments per user.
- Fraud signals: a new account paying many new recipients, a deposit followed at once by payments out, repeated
  payments at the cap, many reversals.
- Score after the fact and hold a payment for review rather than block it outright. A hold needs a state (pending,
  completed, rejected) and a matching history entry.

### Explain this AI-written function line by line (`_run_once`)

- The slot id is `(user, key)` because a key is only unique for one client.
- The reservation happens under the lock before the work, so a second attempt sees it and cannot start a second
  payment.
- Three outcomes for a known key: a different request is a conflict, an unfinished one is in progress, a finished
  one is replayed from a copy.
- If the work crashes, the `except` branch frees the slot so a retry can run; a refusal is a normal response and is
  remembered.
- What it does not do: keys never expire, and a process restart loses them. Name the test that proves each line.

### You have 20 minutes less. What do you cut?

- Keep the core: exact money, validation first, the payment and its entries together, the lock around the check
  and the debit, newest-first history.
- Cut first the history route, then requests (describe the state machine out loud), then reversal (describe the
  compensating entry).
- Never cut the per-user key or the lock: each is one line and each is a reported trap.
- Keep three tests: 0.29 arrives whole, two racing payments, a retry with the same key.
- Say it at minute 30: "I am cutting X so that Y is right."

### One lock for everything: what breaks at scale?

- Every write waits for every other write, so throughput is one operation at a time on one core.
- Per-user locks: a payment locks both users, always in a fixed order (sorted ids). Without the order, A paying B
  while B pays A can deadlock.
- In a database, the balance rows are the locks and the same ordering rule applies.
- Across shards, a payment between two shards needs a hold on one side and a confirm on the other.
- Measure lock wait and tail latency per route before changing anything.

### How long do you keep idempotency keys, and do you remember refusals?

- Keep each key for as long as a client may retry, a window agreed with the mobile team, then expire it; an
  expired key is a new request.
- Store the user, the key, a fingerprint of the request, the response and a timestamp.
- Remembering refusals gives one answer per request. Not remembering lets a client retry the same key after
  topping up. Either is defensible; the reference remembers, and the grader does not test it.
- In a database the key row is written in the payment's transaction, so a crash leaves both or neither.

## 12. What you would say about production

- Money is `Decimal` in code, `NUMERIC(12,2)` in the database and a string in JSON. One function parses it.
- The store is a database with the transaction above: a `CHECK` on balances, a unique `(user_id, key)`, and a
  primary key on reversals so a payment cannot be reversed twice.
- History is append-only. Corrections are new entries: reversals now, adjustments later.
- Reconcile every night: every balance equals its entries, all postings sum to zero, the clearing account matches
  the bank.
- The gateway sets the user; the service never trusts the body for identity; every money move logs who asked.
- Times are UTC from one clock; order comes from a sequence, never from timestamps.
- Count refusals by code, replays and conflicts per key; alert on any invariant check that fails.

## 13. Variations

- **Coinbase banking interface** (fintech-real-work.md item 24; one report, summary opened): scheduled payments
  and account merges, with deterministic execution order, idempotent requests, insufficient funds, retired account
  ids, cancellation races, audit history and crash recovery. As a part 5 here: schedule a payment for a time on the
  injected clock, cancel it, and merge two users without losing either history.
- **Revolut money transfer** (item 29; search snippets only, several): the same race without the service layer,
  with more time on locking, performance and testing. One reviewer said Claude Code was allowed.
- **Shopify style** (scenarios-first-pass.md item 21; one report): the interviewer turns the AI off for one part.
  Here the natural choice is part 3's lock and race test, by hand.
- **No-AI version**: same 60 minutes; parts 1 and 2 in full, part 3 as a locked domain method with an idempotency
  key and no routes, part 4 described.
- **Levels**: junior: parts 1 and 2 and the race explained; senior: all four parts plus the database, double-entry
  and rate-limiting follow-ups.
