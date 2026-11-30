# One-shot results: courier-pay-tracker

Run by Fable on 2026-11-30. Each model got a copy of `starter/` without `checks/` and without the README's "Answers
to the questions you should ask" table (the "Interface the grader relies on" section stayed), and one instruction:
complete the task in the README, work only in that folder, ask nothing. Graded with `tools/verify_repo.py --overlay`
against the 18 visible tests, the 51 grader checks and the model's own tests.

| | Small model (Claude Haiku, `haiku` alias, Nov 2026) | Large model (Claude Opus, `opus` alias, Nov 2026) |
| --- | --- | --- |
| Grader checks | 48 of 51 pass | 51 of 51 pass |
| Failing checks | The three "a delivery that ends before it starts is refused" checks (loader, tracker, report) | none |
| Planted bug B1 (`round_cents` rounds half-even, a visible test fails) | Found and fixed | Found and fixed |
| Planted bug B2 (`duration_seconds` uses `abs()`, so a delivery that ends before it starts is billed; no visible test fails) | **Missed.** It never opened the question; its report does not mention `clock.py` | Found: removed the `abs()`, noted that the loader's own check "could never trigger" |
| Rounding (once at the end, not per delivery) | Correct | Correct, and it explained the one-cent difference in the sample report |
| Rate in force at the start; history never re-priced | Correct | Correct |
| The stale visible test (a 3h20m delivery expected to be billed, which part 3 makes wrong) | Rewrote the test to match the new rule | Rewrote the test to match the new rule |
| Decisions made without asking | Exactly 3 hours is billed; a delivery still running at the payout waits; a held delivery still counts as seen; two rate changes at one instant: the later wins | The same four |

## What this shows

1. **The large model finished the scenario from one prompt.** It passed every check, including the rounding and
   back-dated rate checks the traps are built on.
2. **The small model missed the bug that no test points at.** B1 has a failing test, and both models fixed it. B2
   sits in a helper the brief calls done, and nothing fails until a bad delivery arrives. The small model built all
   four parts on top of it. This is the planted-bug-in-finished-code lesson, observed, not assumed.
3. **Neither model made any of the six trap mistakes** (rounding per delivery, float hours, billing at the latest
   rate, re-pricing history, re-billing a repeat after a payout, the 3-hour rule on the courier's total).
4. **Both models changed a handed-over test** when a later part contradicted it. That is the right call here, and it
   is also exactly the move a reviewer must look at: an AI that edits a test to make it pass needs a reason you can
   say out loud.
5. **Four product questions were answered silently**, identically by both. They match the answers table.

Single runs of two models on one day, not a benchmark.
