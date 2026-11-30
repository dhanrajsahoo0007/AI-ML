# Dossier: order-refund-service

Everything in this repo is original: Kettlecart, the code, the policy, the orders, the incident, every number and
name. Only the theme and the shape of the round come from the sources below.

## 1. What the real round is reported to be

| Fact | Source | Reliability |
| --- | --- | --- |
| DoorDash runs an "AI-assisted engineering working session": 60 minutes, your own machine and IDE, Cursor, Claude Code or Codex. It replaces the algorithmic coding rounds | DoorDash careers blog, about 19 Mar 2026, read through the daily.dev summary (`research/formats.md`) | Official, second-hand (the post returned 403) |
| The task is realistic DoorDash-style feature work in an unfamiliar codebase. Graded on navigating unfamiliar code, pragmatic tradeoffs, handling ambiguity, validating output rigorously, communicating reasoning | Same | Official, second-hand |
| Five signals: orientation, AI use and verification, debugging, scope management, explaining tradeoffs. Finishing matters less than "a tight loop and good judgment" | aceround's summary of the post (`research/service-debugging.md` item 8) | Official, second-hand |
| Official examples: extend an order-dispatch system, a "smart menu composer", automate support-request resolution. A pilot with three services (order, fulfillment, message bus) cost candidates 15 to 20 minutes of exploring, so DoorDash moved to smaller projects | Same | Official, second-hand |
| A "two refund microservices from a starter repo" variant | Same item | Search snippet only |
| "AI Code Craft": a DAG workflow that issues refunds automatically; follow-ups add partial refunds (explain the generated code) and "the workflow is slow, how do you cut user wait time?" | PracHub candidate experience (`service-debugging.md` item 5) | One report, page opened; matches an aced.io example |
| In that round the AI returned about 10 options; the candidate walked through all of them and felt it cost points. Picking the feasible ones against the existing code was what mattered | Same | One report |
| Order-support decision DAG: decide refund, close or escalate ("is the order late? then refund"); paired with a debugging round whose follow-up was what to watch when pushing to production | PracHub (`research/scenarios-first-pass.md` item 27) | One report, page opened |
| Refund carried out by two cooperating services: service boundaries, a refund state machine, idempotent retries, declines and timeouts, a runnable simulation. A variant asks "which integration test catches a refund committed just before an HTTP timeout?". Another variant's mock client had `get_order`, `get_current_eta` and `issue_refund(order_id, percent)` | PracHub (`research/fintech-real-work.md` item 9) | Several reports; the mock-client variant is snippet only |
| Timeout refund workflow: deterministic, idempotent and retry-safe against the payment client. Trap: check the stored state and the refund events already emitted before calling the payment client; the key must come only from the order ID plus the refund type | PracHub (`fintech-real-work.md` item 10) | One report, summary |
| A candidate who skipped clarifying questions and over-staged the work ran out of time | PracHub (`fintech-real-work.md` item 11) | One report, vague |

We do not know the real codebase, the real rules, the real tests or the rubric wording. The page must say
"modelled on a round reported at DoorDash", never "DoorDash asks this".

## 2. What is ours, and why

| Ours | Why |
| --- | --- |
| A debug-then-extend round in an existing two-service codebase (657 non-blank lines), not a blank repo | The official format is feature work in an unfamiliar codebase; the reports name a refund state machine, timeouts and partial refunds. One repo can carry all of it |
| Two services and a fake network in one process | DoorDash reportedly moved away from a three-service pilot because exploring cost 15 to 20 minutes. Two small services keep the boundary (the whole point of the double refund) and keep orientation near 5 minutes |
| Part 1 is an incident with a log excerpt | The reported trap is a refund committed just before a timeout. An incident makes the candidate trace it instead of being told |
| The policy lives in `docs/`, not in the brief | Requirements that surface only by reading are what the format grades (orientation, ambiguity) |
| A 24-hour key expiry in payments | Real processors expire idempotency keys. It makes the reported trap (call payments without checking what was already emitted) observable in a test |
| Ticket id plus order id as the key | See follow-up 5. The report says order plus refund type; our policy allows several partial refunds of one type on one order |
| Our numbers: 2-second timeout, 3 attempts, 0.5 and 1 second backoff, SP-1 to SP-9 with 20 and 45 minute bands, 25% and 50%, three refunds in 30 days | Invented to make every boundary testable |

## 3. The design in ten lines

1. Order-support decides and orchestrates; payments executes refunds and owns a ledger of charges, refunds and
   idempotency keys kept for 24 hours.
2. They meet only in `FakeNetwork`, which injects six faults and latency on a `FakeClock`. Nothing sleeps.
3. `handle_ticket` builds `Facts`, runs `decide`, prices the plan, and hands it to `RefundWorkflow`, which calls
   `PaymentsClient`, which calls the network, which calls `PaymentsService`.
4. Support's rows live in its own `Database`. `restart_support()` keeps the database and loses memory, so a
   simulated crash tests what was written, not what was meant.
5. One `EventLog` holds both services' lines. `python3 -m kettle.system` replays SUP-2291.
6. Part 1: the key is built from a send time the retry loop resets (B1); behind it, a 200 replay is counted as
   a failure (B2).
7. Part 2: v1 rules must become policy v3, whose order and thresholds live in `docs/support-policy.md`; the
   facts measure lateness from the wrong time (B3).
8. Part 3: partial refunds with one rounding, and a cap that payments enforces per order instead of per request.
9. Part 4: a write-ahead row with explicit states; `resume()` asks payments before sending again; unknown is
   escalated, never closed.
10. 43 checks through about 15 public names; 6 traps; 3 planted bugs; 11 thin visible tests.

## 4. Each part

| Part | Minutes | Intent | What it tests in the candidate |
| --- | --- | --- | --- |
| 1. Refunded twice | 15 | Trace one request across a service boundary from a log | Reads the incident and the log before prompting; notices the two keys differ by 2,500 ms (timeout plus backoff); finds where `requested_at` is set; writes the fault-injection test first; finds B2 the moment B1 is fixed |
| 2. Decision rules | 12 | Turn a policy into an ordered rule list support can read | Finds the policy file; keeps the policy's order (items before lateness, escalations first); gets `>= 3`, 20 and 45 right; reads `orders.py` and catches B3 |
| 3. Partial refunds | 13 | Exact money and an invariant that spans requests | Rounds once, half up; uses what was paid (promo) and what is left (console refunds); moves the cap into payments instead of trusting the existing per-request check |
| 4. Retry-safe | 12 | A state machine that is right under faults | Writes the row before the call; separates declined from unknown; looks up before re-sending; escalates unknown; keeps `ProcessCrash` uncaught |

Minute budget across 60: 4 orienting (README, incident, run the tests), 15 + 12 + 13 + 12 on the parts, 4 for
`checks/` and the wrap-up. The parts in `scenario.json` add to 52.

## 5. Planted bugs

| Id | File:line | Bug | How a candidate finds it |
| --- | --- | --- | --- |
| B1 | `kettle/payments_client.py:34` | The key is `order:ticket:requested_at`, and the retry loop sets `requested_at = clock.now()` before every attempt. The comment's reason (keeping two agent refunds on one ticket apart) is wrong: one ticket gets at most one refund | The incident log shows two keys 2,500 ms apart: 2 s of timeout plus 0.5 s of backoff. Search for where the key is built, then for every writer of `requested_at`. `python3 -m kettle.system` reproduces it in a second. `tests/test_part1.py` fails on it |
| B2 | `kettle/payments_client.py:65` | Only 201 is success. The 200 replay that payments documents raises `PaymentsError`, so the workflow records "failed" and closes the ticket as `refund_failed` while the money moved | It appears the moment B1 is fixed: the visible incident test still fails, now on `'close' != 'refund'`. Reading the payments API table in the README (200 is a replay) catches it before running anything. One check reproduces it alone: the same ticket sent twice in the same instant gets the same key under B1, so the replay path runs |
| B3 | `kettle/support.py:87` | Lateness is measured from `eta`, with a comment calling it "the most accurate promise we have". The `orders.py` docstring and policy v3 both say the promised time | Reading `orders.py` (its docstring defines all four times) or the policy's "How to use it" section. No visible test catches it: the sample orders' ETA lateness falls in the same band as their real lateness. Two checks use an order whose ETA slipped 25 minutes |

Honest notes:

- B2's isolated check depends on the fake clock not moving between two calls (no latency is set), so B1 builds
  the same key twice. With latency set, B1 would mask B2 there too. The dossier and page should present it as
  "the double click that also hits B2", which it is.
- All three are in code the brief calls working. None is in a stub.

## 6. Traps

Each trap is the reference solution with one plausible mistake (`traps/<id>/`). "Visible" means `tests/` catches it.

| Trap | Mistake | Caught by checks | Visible? | Reported or ours |
| --- | --- | --- | --- | --- |
| t1-key-per-attempt | Key is `order:ticket:attempt` | Part 1 retry checks, the Part 4 partial-refund retry, 500 after commit | Yes (`test_ticket_reports_the_refund_payments_made`) | Reported (key from the wrong fields) |
| t2-resend-without-asking | Resume re-sends the same key without asking payments | The two "a day later" checks | No | Reported (check what was emitted before calling payments); the 24-hour expiry is ours |
| t3-round-each-line | Each line rounded, then summed | 50% of two 3.45 items; 25% of three 2.30 items | No | Reported in the Rippling courier round; applied here by us |
| t4-timeout-means-failed | Three timeouts mark the refund declined, no lookup | The four unknown-outcome checks | No | Ours; theme reported (declines and timeouts) |
| t5-cap-per-request | Payments checks each refund against the whole charge | The two direct payments-cap checks | No | Ours, Tambon et al. "missing corner case" |
| t6-server-error-means-declined | A 500 is read as a refusal | 500 after commit; 500 then 503s | No | Ours, CodeRabbit (error handling nearly 2x) |

Reasoning:

- **t1** is the most likely AI fix. Asked to "make the key deterministic", a model removes the timestamp and reaches
  for something that is still unique per call. It is the one trap the visible tests catch, on purpose, so the page
  can contrast it with five they miss. Note the interplay: once Part 3's cap is in, a second full refund is
  declined by payments, so the ledger is right and only the ticket is wrong. A partial refund fits under the
  cap and is paid twice. That is why `checks/test_part4.py::TestRetries` uses a partial refund: "the cap saved
  us" is not a fix.
- **t2** is what "the key makes it safe" produces. It is right for a day. The payments docstring says keys are
  forgotten after 24 hours, and the README says a resume can run days later. Both "a day later" checks use a
  partial refund, because a full one would be stopped by the cap and only show as a wrong state.
- **t3** passes every visible test because the visible amounts divide evenly (25% of 26.40, 100% of 4.60).
- **t4** is the natural reading of "payments did not answer three times". The real outcome is unknown: the first
  call may have committed. With a final "declined", resume never looks again and the agent is told nothing moved.
- **t5** is invisible end to end because support clamps to `refundable` before it asks. A second line of defence
  hides a broken first one. Only a check that calls payments directly, as the console would, sees it.
- **t6** separates the two 5xx cases. 503 means payments did not handle the call; 500 may come after the commit.
  The starter itself treats every non-201 status as a failure, so a candidate who keeps the starter's habit for
  500 lands here.

## 7. Design notes on the grader

- **Contract, not shape.** `checks/` uses only the names in the README's "Interface the grader relies on". It
  never touches support's tables, `RefundRequest`, `RefundPlan`, `RefundWorkflow` or `PaymentsClient`. Proof run
  on 2026-11-30: in a copy of starter plus solution we renamed `RefundWorkflow._settle`, `SupportService._from_row`,
  support's `refunds` table and `PaymentsClient.find_refund`; all 43 checks and 11 tests still passed.
- **No hangs.** No check runs a hook or a thread. Faults are data the network consumes; nothing calls back into
  support. The only loops are the candidate's own, and the checker's subprocess timeout covers those.
- **Deterministic.** Fake clock, sequential refund ids, no randomness, no wall-clock reads. The suite runs in
  about 0.01 s.
- **Robust to design choices.** Checks that pile up faults use `times=50`, so any reasonable retry count is
  graded the same. The unknown-outcome checks assert `<= 1` refund before resume, so a design that looks up before its
  first send is not penalised. Faults are filtered to `/refunds`, so a design that reads the charge first still
  gets that read.
- **Failure messages carry the event log**, so a learner reads a trace, not only an assertion.
- On the starter, 49 of 54 tests fail: by assertion on B1, B2 or B3, by v1 rules not being policy v3, or by
  `NotImplementedError` from the part 3 and part 4 stubs. Five pass: in `tests/`, the happy-path refund and
  payments' own key handling; in `checks/`, three regressions (a 503 retry, the full-refund amount, a replay
  that must not count twice against the cap).

## 8. Clarifying questions (and the answers the README assumes)

| Question | Assumed answer |
| --- | --- |
| Can one ticket lead to more than one refund? | No. A second problem is a second ticket |
| The support tool sends the same ticket twice. What then? | The same answer both times, at most one refund |
| Does a 200 from payments mean the refund happened? | Yes, it is a replay |
| Several rules apply. Which wins? | The first in the policy's order; never combined |
| Lateness from which time, and how rounded? | From `promised_at`, whole minutes rounded down |
| How is money rounded? | Exactly, then once at the end, half up, to the cent |
| What did the customer pay? | The charge, after any promo. Console refunds count |
| The rule's amount is more than what is left? | Refund what is left; nothing left closes the ticket as `fully_refunded` |
| A timeout or a 500: did the refund fail? | Unknown. Retry with the same key; still unknown means escalate with `refund_unknown` |
| How long does payments remember a key? | 24 hours; a resume may run days later |
| The worker dies before payments hears about the refund? | `resume()` must still pay it, once |
| Attempts and timeouts? | Keep the client's: 3 attempts, 2 s, 0.5 s then 1 s |
| Two workers at once? | Out of scope; a follow-up |

## 9. Follow-up questions with model answers

### Which integration test catches a refund committed just before a timeout?

- One that lets the real payments handler run and loses only the answer: `timeout_after` on the first
  `POST /refunds`, then assert on payments' ledger (exactly one refund) and on the ticket (it reports that refund).
- A unit test with a mocked client cannot: the mock either returns or raises, and the commit-then-timeout case
  lives exactly between the two.
- Assert the ledger, not the client's return value. The starter's own logs said "refund.done" while two refunds
  existed.
- In production: a fault-injecting proxy in front of payments' sandbox that drops responses after the upstream
  answers, run in CI against the real client.

### What would you watch when you ship this?

- Refunds per ticket (must never exceed 1) and refunded total per order against what was paid (alert above 100%).
- Count and age of `unknown` refunds, and the resume backlog. An unknown older than a few minutes pages someone.
- Payments' latency p99 against our 2-second timeout; the replay (200) rate; any 409 `key_reused`, which means a bug.
- A daily reconciliation: support's rows against payments' ledger, by reference. SUP-2291 was found by finance;
  next time a job finds it first.
- Policy v3 in shadow first: run v1 and v3 on the same tickets, act on v1, and diff the decisions for a day.

### The workflow is slow. How do you cut the customer's wait?

- Measure first: the event log gives every hop's time. A ticket makes 2 sequential payments calls on the happy
  path. In a bad minute, three 2-second timeouts and two backoffs add 7.5 seconds, and the lookup after them up
  to 2 more.
- Answer the customer once the decision and the pending row are durable ("your refund is on its way"), and let
  the worker pay it. The state machine already supports this: `resume()` is the worker.
- Do not block a close or an escalation on payments at all.
- Fetch the charge in parallel with the facts, or cache it briefly; payments' own cap keeps a stale value safe.
- Those two fit this code. The other eight an assistant offers (queues, sagas, a workflow engine, a cache
  layer...) are worth a sentence each, not a walk-through.

### Your AI gave you ten ways to make this retry-safe. Which do you pick?

- The reported lesson: one candidate walked through all ten and felt it cost points. Pick the ones that fit the
  existing code, say why, and drop the rest in a sentence.
- Here that is two: a stable key from the business event plus a write-ahead row with a resume that asks payments
  first (12 minutes, uses what exists); or a durable workflow engine (the production answer, not a 12-minute one).
- Say what the others would cost: two-phase commit needs payments to cooperate; distributed locks do not fix
  a lost answer; "just retry less" changes nothing about the key.

### Why order plus ticket for the key, when the report says order plus refund type?

- The key must identify one logical refund. The report's order-plus-type works when an order gets at most one
  refund per type.
- Policy v3 allows several item refunds on one order (two tickets about two different missing items). Order
  plus type would make the second a replay of the first, or a 409.
- Order plus ticket is still built only from the business event: no clock, no attempt, no random part. It is
  stored in the row and never rebuilt.
- What it does not cover, a customer opening two tickets for the same problem, is a policy question (a
  duplicate rule), and payments' cap bounds the damage meanwhile.

### Two workers, or a worker and an agent at the console, refund the same order at once. What breaks?

- Support's clamp reads `refundable` and then asks; both can read 20.00 and both ask for 20.00.
- Payments must check and insert under one lock or one transaction per charge. In this repo it is
  single-threaded, so the check and the insert cannot interleave; in production that needs a row lock or a
  constraint.
- Two workers on the same ticket: claim the row with a compare-and-set lease before driving it, and let the lease
  expire so a dead worker's rows are picked up.
- The key already makes two sends of one ticket safe; the lease avoids the wasted second call.

### How do you find and recover the refunds SUP-2291 already paid twice?

- Query payments' ledger for orders with more than one refund carrying the same reference (ticket id) inside a
  few seconds. Those are B1's doubles; the incident gives the window.
- Do not reverse anything automatically. Hand finance a list with both refund ids, amounts and the ticket.
- Decide with support whether to claw back. Often the cost and goodwill say no; the fix is what matters.
- Add the reconciliation job from the "what to watch" answer so the next one is found the same day.

### Support wants to change a threshold. How, safely?

- The rules are data (`RULES`) with the policy's ids and words, so a change is one row and a reviewable diff.
- Replay last month's tickets through old and new rules and show support the decisions that change, with
  amounts, before it ships.
- Thresholds could move to config, but a policy change is a money change: it keeps review and a rollback either way.

## 10. What a strong candidate does by hand, and what they delegate

**By hand:**

- Read the README, the incident and its log, and run the visible tests before prompting (about 4 minutes).
- Say the hypothesis out loud: "the second request had a different key; something time-like is in it".
- Choose the key's fields, and say why not the attempt, the time, or the refund type.
- Choose the states and where the row is written. Decide that 500 and timeouts are unknown and 503 is retryable.
- Read the policy and check the AI's rule list against it line by line, including the order.
- Pick the rounding rule and where the cap lives (payments, with support's clamp as courtesy).

**Delegate, then verify:**

- "Map this repo: which function builds the idempotency key, and who writes each field it uses?" Then open the
  two lines it names.
- The fault-injection test for SUP-2291, given the fault name and the assertion on the ledger.
- Transcribing the policy table into `RULES`. Then diff it against the policy by eye.
- Amount test tables with boundary values; the resume loop's boilerplate.
- Never: "fix the double refunds" with the README pasted. The AI fixes B1 and stops; B2 and the key's meaning
  are the round.

## 11. What you would say about production

- The incident is a contract problem, not a payments problem: the idempotency key is part of our API with
  payments, and it was built from the wrong fields. Write the key's rule down where both teams see it.
- Persist intent before side effects. The pending row is a small outbox; in production it is a table with a
  unique key on the ticket and a lease column.
- Unknown is a first-class state with an owner, an alert and an age. Never fold it into success or failure.
- Payments enforces the cap in the same transaction as the insert; support's clamp is a courtesy, not a control.
- Keys expire. Anything that can run later than the key's lifetime asks for the existing refund first, by a
  reference payments keeps for ever.
- Ship policy v3 behind a flag, in shadow first, with the decision diff in front of support.
- Reconcile daily against payments' ledger, and let finance see the job's output before the next incident.

## 12. One-shot results

Fable adds `oneshot/RESULTS.md` after running the brief through two models. Expectation, to be checked: a strong
model fixes B1 from the log and finds B2 when its own test fails; it is most likely to miss B3 (no visible test
fails), the 24-hour key expiry (t2) and the cap inside payments (t5), because each needs reading a file the brief
never names.
