# One-shot results: invoice-payment-matching

Run by Fable on 2026-11-30. Each model got a copy of `starter/` without `checks/` and without the README's "Answers
to the questions you should ask" table (the "Interface the grader relies on" section stayed), and one instruction:
complete the task in the README, work only in that folder, ask nothing. Graded with `tools/verify_repo.py --overlay`
against the 20 visible tests, the 58 grader checks and the model's own tests.

| | Small model (Claude Haiku, `haiku` alias, Nov 2026) | Large model (Claude Opus, `opus` alias, Nov 2026) |
| --- | --- | --- |
| Grader checks | 53 of 58 pass | 49 of 58 pass |
| Planted bug B1 (memo pattern accepts only five digits; the data has six) | Found and fixed | Found and fixed |
| Planted bug B2 (`Decimal` built from a JSON float; no visible test fails) | Found and fixed, with the right explanation | Found and fixed, with the right explanation |
| The central decision: may a tolerance match take an invoice that a later payment matches exactly? | Chose three passes over the file (memo, then exact, then tolerance), so exact always wins. This is the answer in the table | Chose strict arrival order, one payment at a time, and said so: "the 2401.00 payment takes INV-100002, and the later 2400.00 payment goes by tolerance to INV-100006" |
| Checks lost to that decision | none | 4: `test_a_memo_later_in_the_file_keeps_its_invoice`, `test_exact_match_on_what_a_later_memo_payment_leaves_open`, `test_turning_the_tolerance_on_never_changes_a_memo_or_exact_match`, `test_tolerance_never_takes_an_invoice_a_later_payment_matches_exactly` |
| A memo naming several invoices (part 4) | Lost 4 checks: it skipped a bad id and paid the rest, and paid in the memo's order | Lost the same 4 checks, same two choices |
| The sample-files command check | Fails (follows from the above) | Fails (follows from the above) |

The four shared part 4 failures are `test_one_bad_id_applies_nothing`,
`test_pays_the_named_invoices_earliest_due_first`, `test_an_invoice_the_money_does_not_reach_gets_nothing` and
`test_the_last_invoice_may_be_paid_in_part`. The answers table says a memo with one bad id applies nothing, and that
the named invoices are paid earliest due first. Both models chose "skip the bad id" and "memo order".

## What this shows

1. **This is the first scenario where neither model finished, and the stronger model scored lower.** Not because the
   code was hard: both found both planted bugs, including the float one that no visible test exposes.
2. **The large model fell into the scenario's central trap by reading the brief the comfortable way.** Processing
   payments in arrival order is the natural implementation, it passes every visible test, and it lets a tolerance
   match take an invoice that a later payment matches exactly. That is `traps/t3-arrival-order`, observed in a real
   run. The model even described the consequence on the sample data and moved on.
3. **Both models made the same two silent choices about multi-invoice memos, and both were wrong** against what
   finance wants. Each choice is defensible; neither was asked.
4. A candidate who asks two questions (does exact beat tolerance across the whole file; what happens when one id in a
   memo is bad) beats both models on this round.

Single runs of two models on one day, not a benchmark.
