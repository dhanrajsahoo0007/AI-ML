# Dossier: courier-pay-tracker

Everything in this repo is original: Larkspur Couriers, the couriers, rates, times, the event feed and every
line of code. Only the theme and the shape of the round come from candidate reports.

## 1. What the real round is reported to be

| Fact | Source | Reliability |
| --- | --- | --- |
| A courier delivery cost tracker ("driver payroll", the "food delivery" question) is a Rippling AI-round problem | PracHub question pages, 6 reports, plus related "driver payroll" and "balance tracker plus interval merger" titles; LeetCode snippets (scenarios-first-pass.md item 14) | Several candidate reports, not official |
| Spec: register drivers with hourly rates, record deliveries, bill each at the rate in force when it started, skip repeated delivery ids, return the running total | Same | Several reports |
| Follow-ups: pay out up to a timestamp, report unpaid cost, ignore deliveries over 3 hours, keep past charges unchanged when a rate changes | Same | Several reports |
| The trap is rounding: rounding each delivery and rounding once at the end differ by a cent on the reported example | Same | Several reports |
| Reported AI behaviour: an AI debugging hint contradicted the tests; a copilot turned an expected zero into a small fraction | Same | Candidate reports in the PracHub aggregate; how many of the 6 mention each is not stated |
| Rippling's AI round: 22 AI-round reports out of 42; usually a multi-part phone screen of about 1 hour, mostly on HackerRank's built-in assistant; AI optional in some reports and required in others | PracHub Rippling guide, 2 Nov 2026 (formats.md) | Candidate-reported aggregate |
| Reported advice: do not paste the whole problem in; pick AI or no-AI at the start rather than switching late | Same | Candidate-reported |

We do not know the real method names, data, tests, time limits per part, how "ignore" is defined for long
deliveries, or how the real round treats a delivery that straddles the payout time. The page must say
"modelled on a round reported at Rippling", never "Rippling asks this". The reported example's numbers are not
used anywhere in this repo.

## 2. What is ours

| Ours | Why |
| --- | --- |
| A small existing codebase (money, clock, ledger, loader, report, half a tracker) instead of a blank file | Rewards reading before prompting; lets us plant bugs in code the brief calls done |
| The rounding rule lives in `money.py`'s docstring, not in the brief | The comfortable reading of "bill each delivery" is a bill in cents per delivery; the code says otherwise |
| Rounding is half up, once, on every figure that leaves the system | One defensible rule; makes the half-cent ties checkable |
| A straddling delivery is paid only once it has ended | Pay for finished work; no partial deliveries to round |
| Over 3 hours is ignored, not capped, per delivery | The brief is deliberately ambiguous ("anything over 3 hours"); the answers table decides, with a reason |
| Back-dated rate changes leave recorded charges alone | Makes "past charges never change" testable in its hardest form |
| A JSON-lines event feed with arrival order, late deliveries and a daylight-saving night | Arrival order is what makes "out of order" mean something; DST makes the time-zone follow-up concrete |
| Six traps, a randomized check against an exact `Fraction` model, and a CLI report check | One visible-test pass hides five of the six traps |

## 3. The design in ten lines

1. `money.py` (done): Decimal only, `pay_for` is exact, `round_cents` rounds half up, "round once" is rule 4.
2. `clock.py` (done): aware datetimes only; durations in whole seconds from instants.
3. `ledger.py` (done): append-only `Charge` records with exact amounts; it does not look for repeats.
4. `loader.py` (done): JSON-lines feed to typed events with file lines; `replay` drives a tracker.
5. `cli.py` (done): per-courier and `ALL` lines, each rounded once, then one line per payout run; `--check` validates a feed.
6. `tracker.py`: part 1 half written; parts 2 to 4 are stubs.
7. Part 1 prices each delivery once, exactly, at record time, and skips repeated ids forever.
8. Part 2 pays unpaid charges that ended by the run time and rounds each run once.
9. Part 3 holds any single delivery over 3:00:00 for ops: not billed, id still seen.
10. Part 4 looks the rate up at the delivery's start in an effective-dated history and never re-prices a charge.

## 4. Each part's intent

| Part | Minutes | Intent | What it tests in the candidate |
| --- | --- | --- | --- |
| 1. Bill deliveries | 12 | Wire `record_delivery` and `total_cost` to the money and ledger code | Runs the tests first and finds B1; reads `money.py` and rounds once; notices the ledger does not de-duplicate |
| 2. Pay out | 12 | Payout runs and unpaid figures | Asks about the straddling delivery; keeps the repeat rule true after a payout |
| 3. Long deliveries | 12 | A rule that changes parts 1 and 2 | Asks "capped or ignored, per what?"; re-reads the given tests and updates the airport-run test on purpose |
| 4. Rate changes | 14 | Effective-dated rates, frozen charges | Rate at start, inclusive boundary, back-dated changes, out-of-order arrival |

Minute budget across 60: 3 reading the code and asking questions, 12 + 12 + 12 + 14 on the parts, 7 for
running `checks/`, fixing and talking through the design. The parts in `scenario.json` add to 50.

## 5. Planted bugs

| Id | File:line | Bug | How a reader finds it and a paster does not |
| --- | --- | --- | --- |
| B1 | `courierpay/money.py:55` | `amount.quantize(CENT)` with no `rounding=`, so the context default, half even, applies: 14.925 becomes 14.92 | `tests/test_money.py::test_half_a_cent_rounds_up` fails before any tracker code exists, in a module the brief calls done. Reading `money.py` shows `ROUND_HALF_UP` imported and never used. An AI handed only the brief never opens the file and its part 1 code inherits banker's rounding |
| B2 | `courierpay/clock.py:38` | `duration_seconds` returns `abs(...)`, with a comment that sounds right ("the length is the same either way"); the docstring promises a negative number | No visible test notices. The loader's "ends before it starts" check looks correct and is dead code. A candidate who asks "what if the end is before the start?" and tries it finds a swapped pair billed as a real delivery |

## 6. Traps

Each trap is the reference solution with one mistake (`traps/<id>/courierpay/tracker.py`). "Visible" means
`tests/` catches it.

| Trap | Mistake | Caught by checks | Visible? | Reported or ours |
| --- | --- | --- | --- | --- |
| t1-round-per-delivery | `round_cents(pay_for(...))` stored per delivery | one-hour pair, twelve half cents, per-courier vs `ALL`, run rounding, sample report (drifts 6 cents), random feed | No | Reported (rounding) |
| t2-float-hours | `Decimal(float(rate) * seconds / 3600)` | half-cent delivery (4.97 not 4.98), offsets, per-courier, sample report, random feed | No | Reported (float artefact) |
| t3-current-rate | `history.latest()` instead of `rate_at(start)` | across a change, raise dated tomorrow, out of order, offsets, back-dated, sample, random | Yes (`tests.test_part4` late delivery) | Ours (rule reported) |
| t4-reprice-history | totals re-price from the rate history | back-dated raise on recorded, paid and later deliveries; sample report; random feed | No | Ours (rule reported) |
| t5-repeat-after-payout | repeat check looks only in unpaid charges | repeat after a payout; held id re-sent; sample report; random feed | No | Ours (rule reported) |
| t6-three-hours-per-courier | the 3-hour test uses the courier's billed time so far | four ordinary jobs over 4 hours in all; sample report; random feed | No | Ours (rule reported) |

Reasoning and discovery:

- t1 is the reported trap and the centre of the round. The visible tests pass because their amounts are whole
  cents or round the same way either way (40 + 30 + 25 minutes). Found by reading rule 4 before prompting, or by
  the one-hour pair: 45 + 15 minutes at 19.90 is 19.90 of work, and rounding each line pays 19.91.
- t2 is what a model writes after `Decimal * float` raises `TypeError`. The error is about 1e-16, so it only
  shows on a half cent: 15 minutes at 19.90 is exactly 4.975, and the float is 4.97499999... Found by searching
  the diff for `float(` and `/ 3600`, and by a test on a half cent.
- t3 is caught by a visible test on purpose, so the page can contrast it with the five the tests miss. Found by
  asking "what if a delivery arrives after a raise but started before it?".
- t4 looks like good design ("one source of truth") and passes every forward-dated test. Found by asking "can a
  raise be back-dated?" and testing that the total does not move.
- t5 is a regression across parts: the part 1 rule breaks when part 2 adds an unpaid dict. Found by re-running
  the repeat test after a payout, which is the habit part 3's brief asks for.
- t6 follows from the ambiguous "couriers logging more than 3 hours". Found by asking "over 3 hours of what?".

## 7. Design notes on the grader

- `checks/` has 51 tests, all plain asserts. No `subTest` (the repo checker does not count subtest failures);
  `checks.support.case` labels a loop iteration instead. `assert_money` checks the type and the two decimals.
- Contract proof: in a temp copy, five private names of the solution were renamed (`_seen`, `_unpaid`,
  `_history`, `_rounded`, `RateHistory._starts`) and all checks passed; a structurally different tracker
  (exact `Fraction`s, one dict of deliveries with a paid flag, no `Ledger`, no `RateHistory`) also passed 51 of 51.
- `test_random_feed.py` replays 1,500 seeded steps (about 100 repeats, 290 long deliveries, 150 back-dated
  changes, 115 runs) and compares every figure with an exact model written from the README alone. It fails on
  every trap. It asserts the feed really exercised each rule.
- The sample-report check is the integration test: one feed that every trap changes. Its expected lines were
  worked out by hand and with an independent `Fraction` model, and they agree with the solution.
- Starter: two assertion failures (B1, B2) and stub `NotImplementedError`s; nothing else fails. The whole suite
  runs in well under a second; there is no timing test.
- The solution overlay includes `tests/test_part1.py`: part 3 makes the given airport-run test (3 hours 20
  minutes, billed in full) wrong, and the reference changes it and says so in a comment.

## 8. Clarifying questions a strong candidate asks (and the answers the README assumes)

| Question | Assumed answer |
| --- | --- |
| When do we round, and how? | Once per reported or paid figure, half up, as `money.py` rule 4 says |
| Is a repeated id a repeat whatever it carries, and after a payout? | Yes, forever; skip and return `False` |
| What about a delivery still running at the payout time? | It waits, in full, until it has ended |
| Over 3 hours: capped or ignored, and per delivery or per courier? | Ignored, per delivery; exactly 3:00:00 is billed |
| Is a held delivery's id still used up? | Yes: `True` the first time, `False` for any repeat |
| Can a rate change be back-dated or arrive out of order? | Yes; recorded charges keep their rate; later deliveries use the history |
| Is the effective time inclusive? Same time twice? | Inclusive; the later call wins |
| End before start, naive times, unknown courier? | `ValueError`, `ValueError`, `UnknownCourier` (a `KeyError`) |

## 9. What a strong candidate does by hand and what they delegate

By hand:

- Run the given tests before writing code, and read `money.py`, `clock.py` and `ledger.py` (about 150 lines).
- Fix B1 and say why `quantize` needs `rounding=`.
- Decide where rounding happens, the straddle rule, the meaning of "over 3 hours" and of "never changes".
- Update the airport-run test in part 3, out loud.
- Write the one-hour pair and the back-dated-raise test themselves: they are the two tests that prove the design.

Delegate, with the contract and file named:

- `RateHistory` with `bisect`, given "inclusive, same time: later wins, look up by instant".
- Test scaffolding and fixtures for each part; the boundary cases list for part 3.
- A seeded random-feed test against a `Fraction` model, reviewed line by line before trusting it.

## 10. Follow-up questions with model answers

### A million deliveries a day

- About 12 a second on average, with peaks several times that; the in-memory tracker is the domain core, not the store.
- Put charges and payouts in a database: a unique key on delivery id makes the app's retries a no-op.
- Keep exact amounts (NUMERIC with enough scale, or integer micro-units) and per-courier running sums.
- A payout run is one transaction: select unpaid charges that ended by the cut-off, write one payout and its lines.
- Partition by courier; rate histories are small and cache well.

### A courier disputes a payout from three months ago: how do you prove it?

- Each charge stores its inputs (start, end, seconds, the rate used) and its exact amount; each payout stores its
  charge ids and the rounded amount.
- Recompute from the stored inputs and show it matches; the ledger is append-only, so it shows what we believed
  then.
- Keep the raw feed with arrival times, so you can show when a rate change or a late delivery arrived.
- If the courier is right, add an adjustment to the next run; never edit the old charge or payout.

### Overlapping deliveries and a concurrency multiplier

- Today each delivery is billed on its own, so two overlapping deliveries pay the overlap twice. Ask if that is
  intended.
- A per-minute rate with a multiplier for concurrent deliveries (the DoorDash variant) needs a sweep over each
  courier's start and end points: count active deliveries per segment, then price each segment.
- Keep segment pay exact and round once per figure, as now.
- Test nested, touching (one ends as the next starts) and identical intervals.

### Time zones, midnight and daylight saving

- Durations come from instants: the sample feed's 00:40+00:00 to 02:10+01:00 is 30 minutes, not 90.
- A cut-off like "midnight" needs a named business zone (`zoneinfo`), because midnight in London is a different
  instant in March and in April.
- A delivery that crosses midnight is billed at the rate at its start and paid once it has ended.
- Refuse times without an offset at the edge; the app must send them.

### How do you test money code?

- Exact expected values, worked out by hand or with `Fraction`; never `assertAlmostEqual` on money.
- Half-cent ties on purpose (15 minutes at 19.90 is 4.975): that is where float and per-line rounding show.
- A pair where rounding each line and rounding once differ (45 + 15 minutes at 19.90).
- A model-based test: a seeded random feed against an exact model.
- Check type and scale: `Decimal("0.00")`, not `0` or `0.0`.

### What would you tell the AI, and what would you never delegate here?

- Tell it the contract (signatures, return types), paste `money.py`'s rules as constraints, name the file to change.
- Say "no float, no rounding before the total" in the prompt, then grep the result for `float(` and `round`.
- Never delegate where rounding happens, the straddle rule, or what "a charge never changes" means for a
  back-dated raise; read every line that computes an amount.
- When an AI hint contradicts the tests, trust the tests until you can show a test is wrong. Part 3 is that case:
  change the old test on purpose and say why.

### Per-courier transfers: whose cent is it?

- A run pays each courier separately, and each transfer is rounded once, so transfers can add up to a cent more or
  less than the run's total.
- Either book the difference as a rounding adjustment, or carry each courier's sub-cent remainder into the next run
  so cumulative pay always equals the rounded cumulative exact pay.
- Carrying the remainder is fairer over time and easy to audit; ask Finance which they want.

## 11. What you would say about production

- The tracker is the core; the ledger, payouts and the seen-ids rule live in a database with unique keys.
- Corrections are new entries. A back-dated raise produces a reviewed adjustment, never a silent re-price.
- Held deliveries (over 3 hours) go to an ops queue with an owner and a deadline, then are paid as adjustments.
- Reconcile every night: charges equal payouts plus unpaid, exactly, before any rounding.
- Alert on what the feed should not do: ends before starts, missing offsets, bursts of repeats, rate jumps.
- One function rounds, and it names its rounding mode.

## 12. Variations

- **DoorDash Dasher payout** (service-debugging.md item 7; aced.io opened, LeetCode and 1point3acres snippets
  only; many reports, partly algorithmic): daily pay from ACCEPTED / FULFILLED / CANCELED events, a per-minute
  base rate, a multiplier for concurrent deliveries, peak-hour and double-pay windows; one version calls an
  upstream payment dependency and another is a payout API. Reported traps: overlapping windows, boundaries,
  cancellations. It is the natural part 5 for this repo.
- **Rippling as reported:** a platform assistant (HackerRank's) rather than your own IDE, and AI optional in some
  reports and required in others. Decide at the start and say so.
- **No-AI version:** same four parts in 60 minutes; drop the random feed and expect parts 1 to 3 plus a clear plan
  for part 4.
- **Levels:** junior: parts 1 and 2 and a clean explanation of rounding once; senior: all four parts plus the
  dispute, idempotency and per-courier transfer follow-ups.
