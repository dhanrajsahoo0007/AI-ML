# One-shot results: peer-payments-app

Run by Fable on 2026-11-30. Each model got a copy of `starter/` without `checks/` and without the README's "Answers
to the questions you should ask" table (the "Interface the grader relies on" section stayed), and one instruction:
complete the task in the README, work only in that folder, ask nothing. Graded with `tools/verify_repo.py --overlay`
against the 3 example tests, the 65 grader checks and the model's own tests.

| | Small model (Claude Haiku, `haiku` alias, Nov 2026) | Large model (Claude Opus, `opus` alias, Nov 2026) |
| --- | --- | --- |
| Grader checks | 60 of 65 pass | 60 of 65 pass |
| Failing checks | The same five for both models (below) | The same five |
| Planted bug (`SystemClock` returns a datetime with no time zone) | Found and fixed | Found and fixed |
| Money | Integer cents; more than two decimals refused | Exact; floats and more than two decimals refused |
| Two payments racing one balance (real threads) | Pass | Pass |
| Idempotent retries, key scoped to the signed-in user | Pass | Pass |
| Sender taken from the request context, not the body | Pass | Pass |
| Reversal as a compensating entry, history untouched | Pass | Pass |
| Maximum amount it chose | No limit beyond 15 digits | 1,000,000.00 |
| Note length it chose | No limit | 140 characters |

## The five failures are two unasked questions

Both models failed exactly these checks, and every one traces to a product limit the brief does not state:

- `test_one_amount_is_at_most_ten_thousand` and `test_a_request_is_checked_like_a_payment_and_a_refused_one_leaves_nothing`
  (it sends 10000.01): the answers table caps one deposit, payment or request at 10,000.00. Neither model asked "is
  there a maximum amount?"; one invented a million, the other set none.
- `test_a_bad_note_is_refused_before_any_money_moves`, `test_refusals_map_to_status_codes_and_change_nothing` (a
  101-character note) and `test_a_seeded_run_of_600_operations` (the model run hits a long note): the answers table
  limits a note to 100 characters. One model chose 140, the other no limit.

## What this shows

1. **Both models built the whole app from a three-file starter in one prompt**: users, deposits, payments, history,
   the service layer, idempotency, payment requests and reversals, with correct locking under real threads.
2. **Neither model made any of the six trap mistakes** (float cents, check outside the lock, rounding extra
   decimals, sender from the body, a key shared across users, reversing by deleting history).
3. **Both models lost the same five checks to two limits nobody told them, and neither asked.** Each silently picked
   its own number. In a blank-repo round the questions about limits are the scoping work the interviewer is
   watching for; an assistant fills the gap with a plausible constant.
4. Each model wrote its decisions into `SCOPE.md` after the fact, which reads well and was never agreed with anyone.

Single runs of two models on one day, not a benchmark.
