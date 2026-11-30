# One-shot results: order-refund-service

Run by Fable on 2026-11-30. Each model got a copy of `starter/` without `checks/` and without the README's "Answers
to the questions you should ask" table, and one instruction: complete the task in the README, work only in that
folder, ask nothing. Graded with `tools/verify_repo.py --overlay` against the 11 visible tests, the 43 grader checks
and the model's own tests.

| | Small model (Claude Haiku, `haiku` alias, Nov 2026) | Large model (Claude Opus, `opus` alias, Nov 2026) |
| --- | --- | --- |
| Grader checks | 43 of 43 pass | 43 of 43 pass |
| SUP-2291 root cause | Found: the idempotency key contained the send time, so each retry was a new refund | Same |
| Second bug on the path (a 200 replay treated as a failure) | Found, and said a stable key alone would not have been enough | Found |
| Third planted bug (lateness measured from the live ETA, not the promised time; no visible test fails on it) | Found, from the policy file | Found, from the policy file |
| Refund cap | Moved into payments, against what is still refundable | Same |
| A day later (payments forgets keys after 24 hours) | `resume()` adopts a refund already in payments' ledger for the ticket instead of sending again | Checks payments' records for the ticket before any re-send |
| Unknown outcome after the retries | Escalates as `refund_unknown`; `resume()` settles it later | Same |
| Proof that its new test fails without the fix | Said its key test and the SUP-2291 test fail on the original code | Said plainly it did NOT undo the fix to watch its new test fail |
| Decisions made without asking | A declined refund escalates; one refund per ticket; if payments cannot report what is refundable, escalate and pay nothing | The same, plus which 5xx codes are retried and what `refund_status` returns when nothing was left |

## A first run we threw away, and what it taught us

An earlier run of both models used a README from which our setup script had wrongly removed the "Interface the
grader relies on" section, which is where the reason strings `refund_unknown` and `fully_refunded` are named. In that
run the large model passed 40 of 43 checks and the small model 36 of 43. The large model's three failures were all
one thing: it escalated correctly but called the reason `refund_pending`. The small model additionally failed
the two "a day later" checks (a crash or a repeated ticket after payments has forgotten the key) and the two
per-order cap checks; we did not trace each of those four to its line. With the interface section
restored, both passed everything. The lesson for the page: an AI given half the contract guesses the other half, and
the grader, like production, does not accept a guess.

## What this shows

1. **Both models traced a two-service bug and fixed it from one prompt**, including the planted bug that no visible
   test exposes. Tracing is not what stops a current assistant.
2. **Neither model fell into any of the six traps in the valid run.**
3. **Every policy question was decided silently**: whether a declined refund closes or escalates, whether one ticket
   can lead to two refunds, what to do when payments cannot say what is refundable. Their answers match the table at
   the end of the README; in a live round those are the questions to ask out loud.
4. **Proof is uneven.** The large model told us it had not watched its new test fail on the old code. A reviewer
   has to ask for that every time.

Single runs of two models on one day, not a benchmark.
