# Dossier: idempotent-reminders

Everything in this repo is original: the library network (Larkhaven Libraries), its patrons, titles and
branches, the ticket numbers, the policies (20:00 due time, 48-hour offers, 12-hour window), the fakes, the code
and every number. Only the theme and the shape of the round come from candidate reports. The sibling scenario
`library-app-debug-and-extend` covers the first parts of the same reported assessment with a different library
(Wrenfield); the two repos share no code and no data.

## 1. What the real round is reported to be

| Fact | Source | Reliability |
| --- | --- | --- |
| Instacart online assessment on CodeSignal, 90 minutes, five parts, Claude Code required, Senior Backend and Full-Stack, May to September 2026 | service-debugging.md item 1; fintech-real-work.md item 4 | Several candidate reports, not official |
| A large library-management app: FastAPI backend, JS/React front end. Parts 1 to 3 are search filters and a metrics bug | service-debugging.md items 1 and 2 | Several reports |
| Parts 4 and 5: remind patrons 24 hours before an item is due and again when it is due; when N copies come back, notify the first N eligible holders in FIFO order; idempotent, retry-safe, crash-safe, with tests | service-debugging.md item 3; fintech-real-work.md item 6 | Several reports in one research pass ([O], several), one report in the other ([O], 1x) |
| Complications: due dates and holds change while jobs are queued; the email provider can time out or send duplicate callbacks | fintech-real-work.md item 6 | One report |
| Reported traps: a worker crashes after sending and before recording; duplicate provider callbacks; stale work after a renewal or a hold cancellation; two concurrent returns offering the same queue position; treating "notified" as "claimed"; time-zone boundaries around the 24-hour mark; the scheduler down for hours | service-debugging.md item 3 | Several reports |
| Reported fix direction: derive each notification's key from the business event; recheck state when the job runs; claim recipients atomically; a transactional outbox | service-debugging.md item 3 | Several reports |
| Reported grading points: one stable idempotency key per logical notification, an outbox, an explicit offer/claim model, a time-zone policy | fintech-real-work.md item 6 | One report |
| Reported follow-ups: two copies returned at the same moment; an undeliverable notice; a renewal cancelling stale reminders; the scheduler down for hours | fintech-real-work.md item 6 | One report |
| One candidate used Celery and Redis. Most candidates ran out of time on these parts | service-debugging.md item 3 | Several reports |
| Candidate lessons from the earlier parts: Claude Code was slow; running all tests froze the page; commit after each feature; two agents in the same files broke the build | service-debugging.md item 1; fintech-real-work.md item 4 | Several reports |

We do not know the real app's code, data model, policies, provider, tests or scoring. The page must say
"modelled on a round reported at Instacart", never "Instacart asks this".

## 2. What we changed and why

| Ours | Why |
| --- | --- |
| 60 minutes, four parts, Python standard library, the learner's own editor and AI | The section's format. The reported two parts (reminders, holds) become four: reminders, exactly once, holds, outage |
| No Celery, no Redis, no network: `jobs.py` and `provider.py` are in-memory fakes with switches for crashes, timeouts, outages, rejections, bounces and duplicate callbacks | The fakes make every reported failure reproducible in a unit test with an injected clock |
| The provider does not de-duplicate; it offers `find(reference)` | Most email APIs have no idempotency key. It makes "a timeout is an unknown, not a failure" concrete, and `reference` is a lure that looks like a key |
| The queue gives every attempt a new job id | Makes the reported "key from the business event" rule testable: a key from the job changes on every retry |
| Due times are 20:00 on the patron's clock, stored naive; zones are fixed UTC offsets | Makes the reported time-zone trap concrete without daylight saving or the `tzdata` package, which Windows lacks |
| Live overdue notices with two planted bugs (B1, B2) | Rewards reading the code the brief calls done; the comfortable path is to copy it |
| Offer policy: 48 hours from the moment the copy is set aside; an undeliverable email changes nothing about the offer | Turns "notified is not claimed" and "an undeliverable notice" into rules a grader can check |
| Staleness after an outage: due-soon only before the due moment, due-now for 12 hours, hold notices only while the offer is open | Turns "the scheduler down for hours" into rules a grader can check |
| Reminders are opt-in through `set_reminders`, which refuses until Part 1 is built | Gives Part 1 a stub that fails loudly, and a preference that must be read at send time |

## 3. The design in ten lines

1. `larklib/` is a 906-line (725 non-blank) circulation backend: desk, hold queue, overdue notice, store, queue, provider, CLI.
2. The store, queue and provider stand for outside systems; a restart is a new `App` over the same three.
3. Part 1 adds two reminders per due moment, timed on the patron's clock; B1 puts every due moment in UTC.
4. Part 2 makes every notice exactly once: business key, write-ahead log line, `find()` before any resend.
5. B2, in the live overdue notice, resends after a timeout; the team's own timeout test misses it.
6. Part 3 offers returned copies FIFO to eligible holders inside the return's transaction; offers run 48 hours.
7. Part 4 skips notices that are no longer true after an outage and passes on offers that ran out meanwhile.
8. The reference writes every notice to an outbox in the desk's transaction; a relay hands rows to the queue.
9. `checks/` drives only the README interface; every call runs on a thread with a time limit; 70 checks in 0.4 s.
10. Six traps, each the reference with one change; the visible tests catch only one of them (t5).

## 4. Each part's intent

| Part | Minutes | Intent | What it tests in the candidate |
| --- | --- | --- | --- |
| 1. Due reminders | 12 | Schedule two reminders per due moment, on the patron's clock | Reads `models.Loan.due` and the data, finds B1 behind the comfortable helper, rechecks the loan when the reminder runs (return, renewal, opt-out), keys a reminder by its due moment |
| 2. Exactly once | 14 | Make sending crash-safe against a provider that does not de-duplicate | Reads the provider and queue docs, picks a key from the business event, writes the log line before the call, asks `find()` after an unknown outcome, finds B2, handles callbacks idempotently, closes the dual write with an outbox |
| 3. Hold offers | 14 | An explicit offer/claim model with atomic claims | Reads `holds.eligible` and `OFFER_LASTS`, claims inside the return's transaction, starts the 48 hours at set-aside, collects by checkout, lets an undeliverable email change nothing |
| 4. Back from an outage | 10 | Send what is still true | Writes staleness windows per kind, leans on the Part 1 rechecks for returns and renewals, and catches up on offers that ran out |

Minute budget across 60: 4 reading the brief and the code, 12 + 14 + 14 + 10 on the parts, 6 for the full
suites and the talk. The parts in `scenario.json` add to 50.

## 5. Planted bugs

| Id | File:line | Bug | How a candidate discovers it |
| --- | --- | --- | --- |
| B1 | `larklib/circulation.py:21` | `due_at` attaches `SERVER_ZONE` (UTC) to the receipt's naive due time, with the comment "the servers run on UTC". The overdue notice reaches a -07:00 patron 7 hours early and a +13:00 patron 13 hours late | `tests/test_desk.py` has one failing test on the starter. `python3 -m larklib` prints a column "on their clock" that disagrees with "receipt says due" for every patron outside UTC. The `patron` argument is never used. `models.Loan.due` says the time is on the patron's clock |
| B2 | `larklib/notify.py:22` | `send_email` treats `ProviderTimeout` as "not sent" and sends again at once, with a confident comment. The provider does not de-duplicate, so a timeout after acceptance means two overdue notices | Only by reading: the provider's docstring says a timeout may have sent the email. The team's test `test_provider_timeout_is_retried` uses a timeout before acceptance, so it passes with the bug in place. Exposed by `checks.test_overdue.TestProviderTimeout` |

Lures that are not bugs:

- `send(..., reference=...)` looks like an idempotency key. The docstring says the provider does not
  de-duplicate on it. A candidate who passes a stable reference and stops there fails every crash and timeout
  check.
- The live overdue handler rechecks the loan when it runs (`now < due + OVERDUE_AFTER`). That is the right
  pattern to copy; its weaknesses are B1 and B2, not the recheck.
- `App.start()` already hands back leases from a dead worker. Part 4 needs no new start-up logic in the
  reference; the backlog plus staleness windows do the work.

## 6. Traps

Each trap is the reference solution with one change (`traps/<id>/`). "Visible" means `tests/` catches it.

| Trap | Mistake | Caught by checks | Visible? | Reported or ours |
| --- | --- | --- | --- | --- |
| t1-key-from-job-id | Key is `kind:job.id` | 9 checks: crash after accept, timeout after send, lost ack, hold and overdue crashes, crash during catch-up, the B2 check | No | Reported fix direction; the job-id form is ours |
| t2-send-then-record | No log line before the provider call | 8 checks: crash after accept, timeout after send, hold and overdue crashes, crash during catch-up, the B2 check | No | Reported (crash after sending, before recording) |
| t3-renewal-not-rechecked | Recheck that the loan is open, not that its due moment is unchanged | 4 checks: two renewal checks, renewal during an outage, the overdue notice moving with a renewal | No | Reported (stale work after a renewal) |
| t4-same-holder-twice | Offer the copy after the return's transaction, outside the lock | 1 check: two returns on two threads | No | Reported (two concurrent returns) |
| t5-notified-is-claimed | No end of offer is planned | 5 checks and 1 visible test: expiry, no email, rejected, bounced, outage | Yes (`tests.test_part3_holds`) | Reported (notified treated as claimed) |
| t6-catch-up-sends-everything | `still_true()` always returns True | 6 checks: past due, 12-hour boundary both sides, long outage, catch-up twice, offer ran out | No | Reported (scheduler down for hours); the form is ours |

Reasoning:

- t1 is the first thing an assistant writes when told "make it idempotent" in a codebase with a job queue: the
  job id is right there and unique. Retries after a plain outage still look fine, which is what the team's Part 2
  test tries. Only reading `jobs.py` ("every attempt is its own job") shows the problem.
- t2 is the textbook shape: check the log, send, record. It survives a lost ack, so it passes a casual crash test,
  and fails exactly the crash the brief names.
- t3 follows the brief's own words ("a returned item needs no reminder") and misses the sentence before them. It
  also breaks the live overdue notice after a renewal, a regression a candidate would not expect.
- t4 is "keep transactions short", a good habit in the wrong place. No single-threaded test can see it.
- t5 is visible on purpose: one trap the team's tests do catch, so the page can contrast it with the five they
  miss.
- t6 is the natural catch-up loop. It passes the team's short-outage test because a short outage before the due
  moment is exactly when catching up is right.

## 7. Design notes on the grader

- `checks/` uses only README names. `World` builds an app from JSON in a temp folder, restarts it over the same
  store and queue, and proxies every call through `guarded`, which runs it on a thread with a 5-second limit. A
  deadlock fails a check instead of hanging the suite.
- `drive(until, step)` runs the worker minute by minute and restarts the process after a `WorkerCrash`, as a
  supervisor would. Faults come from the fakes (`crash_after_accept`, `timeout_next`, `fail_next`,
  `crash_before_ack`, `crash_on_enqueue`), so they fire wherever the candidate's code happens to call them.
- The two-thread check sets `Store.read_hook` to a barrier with a 0.2-second timeout, called after each read of
  the holds table. Racy code: both returns read the queue before either writes, and the race shows every time
  (30 of 30 runs, and 24 of 24 under parallel load). Locked code: the second thread waits on the lock, the
  barrier times out, the returns run one after the other.
- The dual-write check accepts both correct outcomes after a crash in `enqueue`: the checkout was undone as a
  whole, or the loan exists and all three of its notices go out exactly once.
- "Recorded once" counts only log records with the statuses the README names, so a candidate may keep extra
  internal records (attempts, "sending").
- `checks/test_fakes.py` pins the provider and queue contracts. Without it, a queue that keeps job ids on retry
  lets t1 pass every behaviour check, and a provider that de-duplicates makes Part 2 trivial.
- Contract proof: renaming three private members of the solution (`_relay_outbox`, `_settled`, `_plan_notices`)
  leaves all 70 checks passing.
- We avoid `unittest.subTest`; loops carry the patron in the assertion message instead.

## 8. Clarifying questions a strong candidate asks (and the answers the README assumes)

The README ends with 21 answers. The five that change the code most:

| Question | Assumed answer |
| --- | --- |
| Due in whose time zone? | 20:00 on the patron's clock (`patron.tz`, a fixed offset). 24 hours before is UTC arithmetic on that moment |
| Does the provider de-duplicate on `reference`? | No. `find(reference)` says whether a message with it was accepted |
| What is still worth sending after an outage? | due-soon only before the due moment; due-now for 12 hours; overdue while still out on that due moment; hold notices only while the offer is open |
| When does an offer's 48 hours start, and what if the email fails? | When the copy is set aside, not when the email arrives. An undeliverable email changes nothing about the offer and is not retried |
| Is the reminder switch read at scheduling or at sending? | At sending: switching off stops queued reminders, and switching on after checkout still counts |

## 9. Follow-up questions with model answers

### Two copies come back at the same moment. What stops both offering the same place in the queue?

- The claim (pick the first eligible holder, mark the hold offered) is one atomic step with the return.
- Here: the store's transaction, which holds a lock. In Postgres: `SELECT ... FOR UPDATE SKIP LOCKED` on the
  waiting holds, or a conditional update (`UPDATE holds SET status = 'offered' WHERE id = ? AND status = 'waiting'`)
  and retry with the next holder when zero rows change.
- Prove it with two real threads and a forced interleaving (the barrier in `checks/test_part3_holds.py`), not
  with a single-threaded test.
- Keep the email out of the transaction: the transaction writes an outbox row; the worker sends.

### The hold notice cannot be delivered. What happens to the queue?

- Nothing different: the offer runs its 48 hours from set-aside and then passes on, so no email failure can
  stall the queue.
- The notice is recorded `undeliverable` once and not retried; a rejected address never becomes deliverable by
  retrying.
- The return itself never calls the provider, so a provider outage cannot fail a return.
- Product question worth raising: pass the copy on at once after a hard bounce? It is faster, but a patron who
  checks the app would lose a copy they could still collect.

### A patron renews while reminders sit in the queue. How do you cancel the stale ones?

- You do not cancel them: each reminder carries the due moment it was planned for, and the handler drops it
  when the loan's due moment has moved. Cancelling queued jobs is a race you cannot win against a running worker.
- The renewal plans fresh notices for the new due moment, with new keys, in the same transaction.
- A reminder already sent for the old moment stays sent; the new moment gets its own.

### The scheduler was down for six hours. What do you do when it comes back?

- Process the backlog, but ask every notice whether it is still true now: due-soon only before the due moment,
  due-now for 12 hours, hold notices only while the offer is open, overdue while the loan is still out.
- Expire offers that ran out during the outage and pass the copies on; the next holder's 48 hours start now.
- Never send a "due soon" for something overdue or returned: that is worse than no email.
- Afterwards: count what was skipped, and alert on scheduler lag long before six hours.

### Why must the key come from the business event and not from the job?

- The key names the thing the patron should hear about once: this loan's reminder for this due moment, this
  hold's offer of this copy.
- Jobs are delivery mechanics. Here every retry is a new job id; in most queues a re-enqueue, a replayed outbox
  row or a duplicate publish is a new job too. A job-derived key changes exactly when you need it to stay the
  same.
- The key must also not be too coarse: patron plus day would merge two loans due together, and loan plus kind
  would block the new reminder after a renewal.

### What is an outbox, and when do you need one?

- A table written in the same transaction as the business change, holding "this must be sent". A relay moves
  rows to the queue or the provider later.
- You need it when a state change and a message to another system must not disagree: a checkout committed with
  no reminder planned, or a reminder planned for a checkout that rolled back.
- The relay delivers at least once, so the consumer must be idempotent. That is where the business key comes in.
- Without one, "commit, then enqueue" loses work on a crash between the two; the grader's `crash_on_enqueue`
  check shows it.

### What would you monitor?

- Lag: now minus `run_at` for the oldest due job. Alert at minutes, not hours.
- Records stuck in "sending" for more than a few minutes: unresolved unknown outcomes.
- Duplicates: more than one accepted message per reference in the provider's export, as a daily reconciliation.
- Bounce and rejection rate per kind, dead jobs per kind, outbox depth and age, and offers expiring uncollected
  (a sign the notices are not reaching people).

### How would you test this without real time or a real provider?

- Inject the clock and fake the provider and queue, with switches for each failure the brief names.
- Assert outcomes, not calls: how many emails each patron got, how many log records exist, which hold holds which
  copy.
- Drive restarts the way production has them: a new process over the same database and queue.
- For races, real threads plus a forced interleaving, each wait with a timeout.

## 10. What a strong candidate does by hand, and what they delegate

By hand:

- Read `models.py`, `jobs.py` and `provider.py` docstrings before prompting; run `python3 -m larklib`.
- Find B1 from the failing test and the CLI column, and B2 from the provider docstring.
- Decide the key, the write-ahead order, where the claim happens (inside the return's transaction), the offer
  clock and the staleness windows. Say each decision aloud.
- Write or review the crash and race tests themselves: they are the proof.

Delegate:

- Email text, the outbox table and relay plumbing, and the draft functions once the rules are fixed.
- Test scaffolding for each fault switch, with the expected counts dictated.
- A first pass at the hold offer code, then review it for the transaction boundary.

## 11. What you would say about production

- With several workers, lease outbox rows (`FOR UPDATE SKIP LOCKED`) and make "find, then send" a per-key lease,
  or two workers can both find nothing and both send.
- Prefer a provider with real idempotency keys; keep `find()` as reconciliation for the unknowns.
- Store real IANA zones and compute due moments with `zoneinfo`; "24 hours before" across a daylight-saving
  change is 23 or 25 wall-clock hours, a product decision to make explicitly.
- Quiet hours and digests (one email for three items due together) are product changes that alter the key and
  the windows; agree them before building.
- Keep the outbox and notification log for audit. `find()` only works while the provider keeps message history;
  an unknown outcome older than that has to be settled by policy (treat it as sent), so alert long before.
- Run a daily reconciliation between the provider's export and the log, and page on scheduler lag.
