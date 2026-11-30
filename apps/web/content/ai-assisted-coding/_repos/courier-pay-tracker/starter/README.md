# Larkspur Couriers: courier pay tracker

## Context

Larkspur Couriers runs bike and van couriers across the city. Couriers are paid by the hour for the time each
delivery takes. The courier app sends us a feed of events: couriers joining, deliveries finished, rate changes and
payout runs. Finance wants one class that keeps track of what we owe each courier.

This repo already has the money helpers, the time helpers, the ledger, the events loader and a small report. The
tracker is partly written: registering a courier works, billing does not. Read the code before you change it. The
money module in particular is the team's agreed way of handling money.

## The task, in four parts

Do the parts in order. Each part must keep the earlier parts working.

1. **Bill deliveries.** Register couriers with an hourly rate. Record finished deliveries: delivery id, courier,
   start time, end time. Bill each delivery at the courier's hourly rate for the time it took. The app sometimes
   sends the same delivery twice; a repeated delivery id is skipped, not billed again. Return the running total
   of what we owe.
2. **Pay out.** Finance pays couriers in runs. `pay_up_to(time)` pays for the work done up to that time and
   returns how much it paid. `unpaid_cost()` returns what we still owe.
3. **Long deliveries.** Ops found couriers logging more than 3 hours on deliveries that should take 40 minutes,
   usually because a job was never closed in the app. From now on, anything over 3 hours is not paid
   automatically; ops reviews it by hand. This applies to everything the tracker records, so it changes what
   parts 1 and 2 report. Check the tests you were given against the new rule.
4. **Rate changes.** Couriers get raises. `set_rate(courier_id, rate, effective)` sets a new hourly rate from
   `effective` onward. A delivery is billed at the rate in force when it started, and a rate change never
   changes a charge we already made.

## Running it

From this folder (Python 3.10 or newer, standard library only):

```
python3 -m unittest discover -s tests -t .
python3 -m courierpay --check data/events.jsonl
python3 -m courierpay data/events.jsonl
```

`--check` only reads and validates the feed, so it works before the tracker does. The report needs all four parts.

The tests in `tests/` are the ones we wrote for you. They are thin on purpose, and they were written before
part 3 existed: write your own tests as you go, and be ready to say what each one proves.

`checks/` is the grader suite. Run it only when you are done, the way a reviewer would:

```
python3 -m unittest discover -s checks -t .
```

## Rules of the round

- 60 minutes.
- You may use any AI assistant you like. You must be able to explain every line you submit, and why it is
  shaped the way it is.
- Keep the public names listed below.
- Talk through your plan before you write code. Ask questions if the brief is unclear.

## Layout

| File | What it is |
| --- | --- |
| `courierpay/money.py` | Parsing rates, exact pay for a span of time, rounding to the cent. Done. |
| `courierpay/clock.py` | Parsing times, durations in seconds. Done. |
| `courierpay/ledger.py` | `Charge` and `Ledger`: the record of what was billed. Done. |
| `courierpay/loader.py` | Reads `data/events.jsonl` into event objects and replays them into a tracker. Done. |
| `courierpay/tracker.py` | `PayTracker`. Part 1 is partly written; parts 2 to 4 are yours. |
| `courierpay/cli.py` | The report: `python3 -m courierpay <events file>`. Done. |
| `data/events.jsonl` | A sample feed: four couriers over one weekend. |
| `tests/` | The tests we wrote for you |
| `checks/` | The grader suite. Run it only at the end |

## Interface the grader relies on

`checks/` tests behaviour through these names only. Keep each one's name and meaning:

- `courierpay.tracker.PayTracker()`, built with no arguments, with:
  - `add_courier(courier_id, hourly_rate)`
  - `record_delivery(delivery_id, courier_id, start, end) -> bool`: `True` if recorded, `False` if the id was
    seen before
  - `total_cost(courier_id=None) -> Decimal`
  - `pay_up_to(up_to) -> Decimal`
  - `unpaid_cost(courier_id=None) -> Decimal`
  - `set_rate(courier_id, hourly_rate, effective)`
- `courierpay.tracker.UnknownCourier`, raised for a courier id that was never added. It is a `KeyError`.
- Rates are passed as text (`"18.45"`) or `Decimal`. Times are timezone-aware `datetime` objects. Every amount the
  tracker returns is a `Decimal` with exactly two decimal places.
- `courierpay.money`: `parse_money`, `pay_for`, `round_cents`.
- `courierpay.clock`: `parse_time`, `duration_seconds`.
- `courierpay.loader`: `read_events(lines)` and `DataError`, which has the 1-based file line in `.line`.
- `courierpay.cli.main(argv, out=None, err=None) -> int`. It prints `courier,billed,unpaid`, then one line per
  courier in the order the couriers were added, then `ALL,<billed>,<unpaid>`, then one line
  `payout,<up_to as written in the file>,<amount>` per payout run, in file order. It returns 0, or 2 for a bad
  events file, with `line N` in the message on stderr and no traceback.
- `courierpay/` may import only the standard library and `courierpay`.

Everything else is yours to change: every underscore name, the ledger's methods, and how the tracker stores
deliveries and rates.

## Answers to the questions you should ask

In a live round you would ask the interviewer. Write your own questions down first, then read this table. The
grader suite assumes these answers.

| Question | Answer |
| --- | --- |
| When do we round to the cent? | Once, on the figure we report or pay, half up, as `courierpay/money.py` says. Never per delivery. A per-courier figure and the all-couriers figure are each rounded once from exact amounts, so the courier lines need not add up to the `ALL` line to the cent. |
| Is time billed by the minute? | By the second. A 37-minute delivery at 18.45 is exactly 11.3775 before rounding. |
| A time without a UTC offset? | Refuse it with `ValueError`, in the tracker and in the loader. We cannot tell which side of a clock change it was on. |
| Times with different offsets? | Compare instants: 09:30+01:00 is 08:30 UTC. Durations, payouts and rate changes all use real elapsed time. |
| Is a delivery id unique across couriers? | Yes. The same id again is the same delivery, whatever courier or times it carries. Skip it and return `False`, forever: after a payout, and when the first one was over 3 hours. |
| A courier id we never added? | Raise `UnknownCourier`, for `record_delivery`, `set_rate`, `total_cost(courier_id)` and `unpaid_cost(courier_id)`. |
| A delivery whose end is before its start? | Refuse it: `record_delivery` raises `ValueError` and records nothing, so the corrected delivery can come again with the same id. The loader raises `DataError` with the file line. A delivery that ends when it starts is fine and costs 0.00. |
| Registering the same courier twice? | `ValueError`. Rate changes go through `set_rate`. |
| A delivery still running at the payout time? | It is paid only once it has ended: a run pays deliveries that ended at or before `up_to`. One that started before and ends after stays unpaid, in full, until a later run. |
| What does `pay_up_to` return? | What this run paid, all couriers together, rounded once. A run with nothing due returns 0.00. A delivery recorded after a run waits for the next run, even if it ended before the earlier run's time. |
| Over 3 hours: capped or ignored? | Ignored, not capped. A delivery that took more than 3:00:00 is not billed, is not unpaid and is never paid out; ops pays it by hand. A capped delivery would look like a real 3-hour job and nobody would review it. Exactly 3:00:00 is billed. |
| Over 3 hours of what? | Of one delivery. Each delivery is judged on its own, however many hours the courier works that day. `record_delivery` still returns `True` for it, and its id counts as seen. |
| When does a rate take effect? | From `effective`, inclusive: a delivery that starts exactly then gets the new rate. The rate given to `add_courier` applies before any change. Two changes with the same effective time: the later call wins. |
| Can a rate change arrive late, with an effective time before deliveries we already recorded? | Yes, Finance back-dates raises. Charges already made keep their rate. Deliveries recorded after the change use it if they started at or after its effective time. |
