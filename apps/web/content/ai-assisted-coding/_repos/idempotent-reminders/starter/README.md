# Larkhaven Libraries: reminders and hold notices

## The brief

> You have joined the platform team at Larkhaven Libraries. Larkhaven lends from five branches and by post, to
> members who live in several time zones. This repo is the circulation backend: checkouts, renewals, returns,
> the hold queue, and the one email we send today, the overdue notice.
>
> In production, jobs run on a Redis-backed queue and email goes out through a provider's API. Here
> `larklib/jobs.py` and `larklib/provider.py` are in-memory fakes with the same contracts, plus switches that
> make them fail the way the real ones do. Nothing in this repo touches the network.
>
> We want two new kinds of email, and we want them to be boring: on time, never twice, never wrong. You have 60
> minutes, your own editor and your own AI.

The desk, the hold queue and the overdue notice are live and in daily use. Reminders and hold offers are not
built.

## Parts

| Part | Minutes | What you do |
| --- | --- | --- |
| 1. Due reminders | 12 | Remind patrons before an item is due, and when it is due |
| 2. Exactly once | 14 | Every notice goes out once and is recorded once, whatever fails |
| 3. Hold offers | 14 | Offer returned copies to the people waiting, fairly |
| 4. Back from an outage | 10 | After downtime, send what is still true and nothing else |

### Part 1: Due reminders (12 minutes)

Email a patron 24 hours before a loan is due, and again when it is due (LARK-318). Patrons opt in on their
account page, which calls `set_reminders`; it refuses until this ticket is built.

Due dates change while reminders wait in the queue: a renewal moves them. A returned item needs no reminder.
`tests/test_part1_reminders.py` holds the team's first tests for this.

### Part 2: Exactly once (14 minutes)

Things go wrong between us and the provider:

- the worker can die after the provider accepted an email and before we wrote down that we sent it;
- the provider can time out after it has sent the email;
- the provider can post the same delivery callback twice.

Each notice must reach the patron once and be recorded once in the notification log, whatever happens. That
includes the overdue notice, which is already live.

### Part 3: Hold offers (14 minutes)

When copies come back, offer them to the patrons waiting for that title, first come first served: when N copies
come back, the first N eligible holders get one each, with an email saying so (LARK-325).

The desk has several counters, so two returns can land at the same moment. Being told is not the same as
collecting: an offer nobody collects moves on to the next person. An email that cannot be delivered must not
hold up the queue.

### Part 4: Back from an outage (10 minutes)

The scheduler goes down now and then; last month it was down for six hours. The new notices must survive that.
When the worker starts after an outage, send what is still true and skip what is not: a "due soon" email for a
book that is already overdue, or already back on the shelf, is worse than no email.

## Layout

| File | What it is |
| --- | --- |
| `larklib/app.py` | `create_app` and `App`: the desk, the worker and the provider's webhook in one process |
| `larklib/circulation.py` | `Library`: checkout, renew, return and holds, and the due-date rules |
| `larklib/holds.py` | The hold queue: who is eligible, how long an offer lasts. Offers are not built |
| `larklib/notify.py` | Emails to patrons, and the overdue notice |
| `larklib/jobs.py` | `JobQueue` and `Worker`: the fake of the production queue |
| `larklib/provider.py` | `FakeEmailProvider`: the fake of the email provider |
| `larklib/store.py` | `Store`: the fake of the database, with transactions |
| `larklib/models.py` | The records: `Patron`, `Title`, `Copy`, `Loan`, `Hold`, `Notification` |
| `larklib/clock.py` | `FakeClock` and time-zone helpers |
| `larklib/errors.py` | Every exception, including `WorkerCrash` |
| `larklib/__main__.py` | Prints the sample library: open loans, due moments, hold queues |
| `data/` | A sample library: 10 patrons, 6 titles, 14 copies, as of 6 April 2026 |
| `tests/` | The team's tests. Add yours here |
| `checks/` | The grader suite. Run it at the end |

## Running it

From this folder, with Python 3.10 or newer and the standard library only:

```
python3 -m unittest discover -s tests -t .
python3 -m unittest tests.test_part1_reminders
python3 -m larklib --at 2026-04-16T12:00Z
```

`checks/` is the grader suite. Run it once, at the end, the way a reviewer would:

```
python3 -m unittest discover -s checks -t .
```

## Rules of the round

- 60 minutes, your own editor, any AI assistant.
- Write your own prompts. Do not paste this README into the AI; tell it what you decided.
- While you work, run one test module at a time. Run the full suites at the end.
- One AI session edits the code at a time.
- Leave the fakes' behaviour alone (`clock.py`, `jobs.py`, `provider.py`): production's queue and provider will
  not change for you. Adding tables and methods to the store is fine.
- Standard library only. You must be able to explain every line you submit, and why it is safe when the
  worker dies halfway through it.

## Interface the grader relies on

`checks/` drives the app only through these names. Keep each one's name and meaning. Everything else is yours
to change: every other module, function and class, every underscore name, and the whole design of how notices
are scheduled and sent.

- `larklib.app.create_app(clock, provider, *, data_dir=None, store=None, queue=None)` returns an `App`. With
  `data_dir`, the store is loaded from the data files below. With `store` and `queue`, the app reuses them: that
  is how the grader restarts the process.
- `App.store` and `App.queue`: the database and the job queue. They outlive the process. Anything your code
  keeps elsewhere in memory is lost on a restart.
- `App.start()`: called once after every `create_app`, before anything else. `App.run_due()`: runs everything
  that is due at `clock.now()`, including work that becomes due while it runs, then returns.
- The desk: `App.checkout(patron_id, copy_id)` and `App.renew(loan_id)` and `App.return_copy(copy_id)` return
  the `Loan`; `App.place_hold(patron_id, title_id)`, `App.pause_hold(hold_id, until)` and
  `App.cancel_hold(hold_id)` return the `Hold`; `App.set_reminders(patron_id, on)`. A refusal raises
  `larklib.errors.CirculationError`.
- Reads: `App.loan(loan_id)`, `App.loans(patron_id)` (open loans), `App.hold(hold_id)`,
  `App.notification_log()`.
- `Loan` fields read: `id`, `due` (naive, the patron's wall clock), `renewals`. `Hold` fields read: `id`,
  `status` (`waiting`, `offered`, `fulfilled`, `expired`, `cancelled`), `copy_id`, `expires_at`. Log record
  fields read: `kind`, `ref`, `status`, `message_id`. Log statuses compared: `sent`, `delivered`, `bounced`,
  `undeliverable`.
- `App.handle_provider_event(event)`: the provider's delivery callback.
- Every email carries `tags={"kind": <kind>, "ref": <id>}`. Kinds: `due_soon`, `due_now`, `overdue`,
  `hold_ready`.
- The fakes stand for systems Larkhaven does not own, so their behaviour is fixed; `checks/test_fakes.py` pins
  it. `larklib.clock.FakeClock(start)`: `now()`, `advance(...)`, `set(when)`.
  `larklib.provider.FakeEmailProvider(clock)`: `send`, `find`, `sent` (messages with `id`, `to`, `subject`,
  `body`, `reference`, `tags`, `at`), `calls`, `pop_events()` (events with `type`, `message_id`, `reference`,
  `at`), and the switches `fail_next`, `timeout_next`, `crash_after_accept`, `reject`, `bounce`,
  `duplicate_callbacks`. `larklib.jobs.JobQueue(clock)`: `enqueue`, `lease_next`, `ack`, `retry`,
  `release_leases`, jobs with `id`, `payload`, `attempt`, and the switches `crash_before_ack` and
  `crash_on_enqueue`.
- `larklib.errors.WorkerCrash`: raised by the fakes to stand in for the process dying. It must reach the caller
  of `run_due()` or of the desk method that hit it. Never catch it.
- `larklib.store.Store.read_hook`: the store calls it after every read of the holds table. Read holds through
  `Store.holds_for` and `Store.hold`; the grader uses the hook to line two threads up.
- Data files, each a JSON list: `patrons.json` (`id`, `name`, `email`, `tz`, `reminders`, `blocked`),
  `titles.json` (`id`, `name`, `author`), `copies.json` (`id`, `title_id`, `branch`), `loans.json` (`id`,
  `copy_id`, `patron_id`, `out_at`, `due`, `returned_at`, `renewals`), `holds.json` (`id`, `title_id`,
  `patron_id`, `placed_at`, `seq`, `status`, `paused_until`).
- `larklib/` imports only the standard library and itself.

## Answers to the questions you should ask

In a live round you would put these to the interviewer. Write your own questions down first, then read this
table. The grader assumes these answers.

| Question | Answer |
| --- | --- |
| When exactly is a loan due? | At the time on the receipt, `loan.due` (20:00 on the due date), on the patron's own clock. `patron.tz` is the patron's zone as a fixed UTC offset such as `+05:30`. Larkhaven's zones have no daylight saving. |
| "24 hours before" in whose time? | 24 hours before that moment. With fixed offsets that is also 20:00 the day before, on the patron's clock. |
| How exact must the timing be? | Production runs the worker once a minute. A notice may go out on the first run at or after its moment, never on a run before it. The grader calls `run_due()` at exactly the minutes it checks. |
| Who gets reminders? | Patrons whose `reminders` switch is on when the reminder is due. Turning it off stops reminders already queued. Overdue notices and hold offers go to everyone. |
| One email per loan, or one per patron? | One per loan. Two loans due at the same moment mean two emails. |
| What happens on a renewal? | The old due moment's notices are dead. The new due moment gets its own reminders and its own overdue notice. A reminder already sent for the old moment stays sent. |
| And on a return? | Nothing more goes out for that loan. |
| How are emails told apart? | By their tags, as the overdue notice does: `kind` and `ref`. `ref` is the loan id for loan notices and the hold id for `hold_ready`. |
| Does the provider de-duplicate on `reference`? | No. Every accepted `send` is one email, whatever the reference. `find(reference)` tells you whether a message with that reference was accepted. |
| What does "recorded once" mean? | `notification_log()` holds one record per notice that reached the provider, with status `sent` (or `delivered` or `bounced` once the callback lands) and the provider's `message_id`. A notice that could not be sent at all (no email on file, address rejected) has one record with status `undeliverable`. Records with any other status are yours; the grader ignores them. |
| How many failures in a row, and how long to recover? | The grader injects at most two failures in a row, then gives the worker an hour of one-minute runs. The queue's own backoff fits. |
| What does a crash or a restart look like? | A fake raises `WorkerCrash`. The grader then calls `create_app` again with the same `store`, `queue`, provider and clock, calls `start()`, and carries on. |
| Who is eligible for a returned copy? | `holds.eligible()`: a waiting hold whose card is not blocked and whose pause, if any, has ended. Paused and blocked holders keep their place; they are skipped, not removed. |
| What order is the queue in? | `Store.holds_for()` order: `placed_at`, then `seq`. |
| How long does an offer last, and from when? | `OFFER_LASTS`, 48 hours, from the moment the copy is set aside for that holder. Not from the email. At exactly 48 hours it is over and passes on. |
| How does a holder collect? | By checking the copy out. While it is offered, nobody else may check it out, and the holder may not once the offer is over. Both are a `CirculationError`. |
| What if the hold email cannot be delivered? | The offer stands, runs its 48 hours and then moves on as usual. Record the notice `undeliverable` once and do not retry it. A return never fails because of the provider. |
| A hold cancelled while offered? | The copy goes to the next eligible holder at once. |
| Nobody eligible is waiting? | The copy goes back on the shelf, and anyone may borrow it. |
| What is still worth sending after an outage? | `due_soon`: only before the due moment. `due_now`: until 12 hours after the due moment. `overdue`: while the loan is still out on that due moment. `hold_ready`: only while that offer is open. Anything older is skipped, not sent late. |
| Does anything run on two threads? | The desk can be called from two threads at once (two counters). `run_due()` runs on one worker. |
