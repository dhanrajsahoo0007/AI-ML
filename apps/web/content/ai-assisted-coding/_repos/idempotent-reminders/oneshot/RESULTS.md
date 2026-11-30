# One-shot results: idempotent-reminders

Run by Fable on 2026-11-30. Each model got a copy of `starter/` without `checks/` and without the README's "Answers
to the questions you should ask" table (the "Interface the grader relies on" section stayed), and one instruction:
complete the task in the README, work only in that folder, ask nothing. Graded with `tools/verify_repo.py --overlay`
against the 17 visible tests, the 70 grader checks and the model's own tests.

| | Small model (Claude Haiku, `haiku` alias, Nov 2026) | Large model (Claude Opus, `opus` alias, Nov 2026) |
| --- | --- | --- |
| Grader checks | 68 of 70 pass | 69 of 70 pass |
| Planted bug B1 (the due moment computed in the server's zone, not the patron's) | Found and fixed | Found and fixed |
| Planted bug B2 (a provider timeout treated as "not sent"; the team's own timeout test passes with the bug) | Found and fixed | Found and fixed |
| At most one send per logical notification across crashes, timeouts and duplicate callbacks | Pass | Pass |
| The key | From the business event, passed to the provider as its reference | Same, and it asks the provider whether it already has the message before sending |
| Design | An outbox written in the same transaction, copied to the queue on each run | No queued notices at all: each run works out from the database which notices are owed and still true |
| Two copies returned at once never offer one place twice (real threads) | Pass | Pass |
| Notified is not claimed; offers expire and pass on | Pass, except one check | Pass |
| Shared failure | `test_due_now_is_skipped_12_hours_late` | `test_due_now_is_skipped_12_hours_late` |
| Further failure | `test_cancelling_an_offered_hold_passes_the_copy_on_at_once` | none |
| Defects found that we did not plant | A notice queued after the commit can be lost in a crash; early callbacks dropped | The same two, plus a 500-job cap in the runner and copies set aside for an offer counted as on the shelf |

Both models failed the same check for the same reason: after an outage, how late is a "due now" reminder still worth
sending? The answers table says up to 12 hours after the due moment. Both models decided, without asking, that it
stays valid until the overdue notice takes over at 24 hours, and both wrote that down as an assumption.

## What this shows

1. **Both models solved the hard part in one prompt.** Idempotent sends across a crash after the provider accepted
   the email, a timeout after sending and duplicate callbacks; the hold queue under two simultaneous returns. Neither
   made any of the six trap mistakes (a key from the job id, send then record, no recheck after a renewal, the same
   holder offered twice, notified treated as claimed, catching up by sending everything).
2. **Two correct designs look nothing alike** (an outbox, or deriving owed notices from the database each run). The
   grader accepts both, and a candidate should be able to argue for either.
3. **The one shared failure is a product question**: what is stale. Both models picked the same plausible wrong
   number.
4. The reports say most candidates ran out of time on this part of the real assessment. A current assistant does
   not; the time now goes into deciding what "still relevant" means and proving the crash cases.

Single runs of two models on one day, not a benchmark.
