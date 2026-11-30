# Dossier: invoice-payment-matching

Everything in this repo is original: Tidewell Supply, its customers, invoice numbers, amounts, memo formats and code.
Only the theme and the shape of the round come from candidate reports.

## 1. What the real round is reported to be

| Fact | Source | Reliability |
| --- | --- | --- |
| Stripe asks candidates to match payments to invoices, in a technical screen and in an integration round, for SWE and intern roles | `research/fintech-real-work.md` item 12, PracHub, December 2025 and September 2026 | Several reports (three), pages opened, not official |
| Part 1: match by the invoice id in the payment memo, and handle the case where nothing matches | Same | Several reports |
| Part 2: no id, match an invoice with the exact amount, earliest due date first | Same | Several reports |
| Part 3: a "forgiveness" range of plus or minus a tolerance, earliest due date first | Same | Several reports |
| An optional part 4 exists; no report says what it is | Same | Several reports |
| Reported traps: exact matches must win over range matches; earlier parts' tests must keep passing | Same | Several reports |
| Whether AI was allowed in these rounds | Item 12 is listed under "practical rounds (AI status unknown, or no AI)" | Unknown. Stripe's AI policy is itself conflicting: candidates report an AI round on the platform's assistant, and an undated document attributed to Stripe bans AI unless agreed in writing (`research/formats.md`, unverified) |
| Building a `Decimal` from a float brings float error into money math | `research/fintech-real-work.md` item 19, Stripe data engineer screen (fee totals from a CSV), April 2026 | One report, page opened |

We do not know the real input formats, field names, memo formats, tests, or the tolerance value. The page must say
"modelled on a round reported at Stripe", never "Stripe asks this", and must say the AI status is unknown.

## 2. What is ours, and why

| Ours | Why |
| --- | --- |
| A starter codebase (models, two loaders, money, memo parser, reports, CLI) with part 1 partly written | The section practises working in existing code; the reports describe a from-scratch build |
| Two planted bugs in modules the README calls done | Rewards reading the code and the data before prompting |
| Part 1 decides what an unknown id, another customer's invoice, a paid invoice and a different amount do | The reports say "handle the case where nothing matches"; we made every branch a decision with a reason string |
| "Apply what was paid": short leaves the rest open, over leaves the rest unapplied, nothing written off | One money rule for every match keeps the parts consistent (part 4's partial payments never contradict part 1) and gives a checkable invariant: every cent is applied or unapplied |
| Rules run in priority passes over the whole file (memo, then exact, then tolerance) | The central ambiguity. The reported trap says exact must win over range; we extended it across payments and made the answers table decide it |
| Payer check on memo matches (`customer_mismatch`) | Not reported. Real cash application has it, and it is the check an AI drops when it rewrites the memo rule from the brief |
| Part 4: several invoices named in one memo, and the unmatched report | The real part 4 is unknown. We picked what finance needs next and what produces the remainder trap |
| Invoice numbers that roll from five to six digits | Makes the memo parser's "done" status false in a way the data shows |
| Own IDE and own AI, not a platform assistant | The section teaches habits, not one vendor's UI |

## 3. The design in ten lines

1. Inputs: `invoices.csv` from billing (issue order, `balance` = still owed at export) and `payments.jsonl` from the bank (arrival order).
2. Every payment comes from a known customer (each customer has its own virtual account).
3. Rule 1, memo: the memo names one or more of our invoices. Any bad id (unknown, another payer's, paid) applies nothing.
4. Rule 2, exact: no id; the payer owes exactly this amount on an open invoice, now.
5. Rule 3, tolerance: no id; the difference is at most the run's tolerance (inclusive, default 0.00).
6. Each rule runs over the whole bank file, in file order, before the next starts.
7. Among invoices that fit: earliest due date, then invoice-file order. Never closest amount, never best assignment.
8. Every rule applies `min(what is left of the payment, what the invoice owes)`; several invoices go earliest due first.
9. Output: per payment, allocations (rule, amount), unapplied amount, and a reason when nothing applied; per invoice, what it still owes.
10. Reports: the matches (audit trail) and the unmatched report (unapplied money, then open invoices by due date).

## 4. Parts, intent and minutes

| Part | Minutes | Intent | What it tests in the candidate |
| --- | --- | --- | --- |
| 1. Invoice id in the memo | 12 | Finish the memo rule; settle the money rule for every later part | Runs the given tests first and finds B1; reads the starter's stubs; asks what a different amount means; adds the payer check |
| 2. Same amount | 12 | Amount matching on what is owed now, earliest due first | Notices part-paid invoices and the net-14 vs net-30 due dates in the data; asks whether memo payments go first |
| 3. Tolerance | 13 | The central decision: exact wins within a payment and across the file | Restructures the starter's one-payment-at-a-time loop into rule passes and can defend why; keeps money in `Decimal` |
| 4. Several invoices, and the leftovers | 13 | Multi-invoice memos and the unmatched report | All-or-nothing validation; remainders stay visible; ties sorted by file order, not by id text |

Minute budget across 60: 4 reading the README, the code and the data and asking questions; 12 + 12 + 13 + 13 on the
parts; 6 for running `checks/`, fixing, and talking through the design. The parts in `scenario.json` add to 50.

## 5. Planted bugs

| Id | File:line | Bug | How a candidate discovers it |
| --- | --- | --- | --- |
| B1 | `armatch/memo.py:18` | The id pattern is `\d{5}\b`. Billing passed INV-99999 in October 2026; the data has INV-100001 to INV-100015. A six-digit id is not found, so the payment drops to the amount rules | `tests/test_memo.py::test_every_invoice_id_in_the_sample_file_is_found` fails in minute 2 for anyone who runs the given tests first. A reader also sees six-digit ids in `data/invoices.csv` against "five digits" in the docstring. On the sample run (reference matcher, only B1 left in) three memo payments end as `no_match` (BK-1123-03, BK-1126-01, BK-1127-02) and their four invoices stay open. With other amounts the same bug gives an `exact` or `tolerance` match whose rule is wrong |
| B2 | `armatch/loader.py:127` | `json.loads` without `parse_float=Decimal`, then `Decimal(value)` on the float. 1347.60 becomes 1347.5999999999999090505..., so equality with an invoice fails | No visible test catches it: they build payments directly or use amounts exact in binary (2400.00). On the sample run (reference matcher, only B2 left in) the reports still print clean cents, but: both BRISK payments of 540.80 match by `tolerance` instead of `exact`; MOSSFERN's 2043.30 misses the 5.00 tolerance and ends `no_match`; three paid invoices are listed as `part_paid` with `0.00`; and HARBOUR's duplicate payment is not `already_paid` because the first one left a fraction of a cent open, so it gets a `0.00` memo allocation. A reader of the loader spots `Decimal(value)` on a JSON number; the reported Stripe fee-CSV trap is the same mistake |

The starter's matcher also has explicit stubs for each part 1 decision, including "the memo names another customer's
invoice". That stub is the only place the payer check appears before the answers table.

## 6. Traps

Each trap is the reference solution with one mistake (`traps/<id>/`). "Visible" means `tests/` catches it.

| Trap | Mistake | Caught by checks | Visible? | Reported or ours |
| --- | --- | --- | --- | --- |
| t1-memo-ignores-payer | Memo rule never compares the invoice's customer with the payer | part 1 payer check, part 4 bad-id table, reports, CLI sample, random invariants | No | Ours (Tambon et al. "missing corner case") |
| t2-first-in-file | `fits[0]` instead of earliest due | part 2 due order, part 3 earliest due, CLI sample | No | Ours; earliest-due rule reported |
| t2-file-balance | Reads `invoice.balance` from the file instead of what is owed now: an invoice is matched twice | part 2 paid once and two payments, rule priority, part 3 turns and steal, random invariants, CLI sample | Yes (`tests.test_part2...two_payments_of_the_same_amount_pay_two_invoices`) | Ours (Tambon et al. "wrong attribute") |
| t3-tolerance-includes-exact | One tolerance pass, labelled exact when equal | exact beats a sooner tolerance invoice, the steal, the metamorphic check, CLI sample | No | Reported (exact must win over range) |
| t3-arrival-order | Each payment runs memo, exact, tolerance in arrival order | memo keeps its invoice, exact on what a later memo leaves, the steal, the metamorphic check, CLI sample | No | Ours (the central ambiguity) |
| t3-float-tolerance | `math.isclose(owed, amount, abs_tol=band)` | float boundary pairs (2048.30/2043.30 at 5.00), CLI sample | No | Ours, next to the reported float trap (B2) |
| t4-remainder-dropped | Unmatched report lists only payments with no allocation | unmatched report, CLI sample | No | Ours (Tambon et al. "missing corner case") |

Reasoning:

- t1 is what you get when the memo rule is rewritten from the README alone: the brief never mentions the payer. The
  starter's stub names the case, so a candidate who reads and extends the code is protected.
- t2-first-in-file passes every visible test because the given two-invoice test lists them in due order. The sample
  file does not: INV-99977 (net 30, issued 5 October) is due after INV-99990 (net 14, issued 19 October).
- t2-file-balance is the one visible trap, kept on purpose so the page can contrast it with the six the given tests
  miss. The model's field is literally called `balance`, which is why an assistant reaches for it.
- t3-tolerance-includes-exact is the reported trap. It passes the visible test because there the exact invoice is
  also the one due first.
- t3-arrival-order is the natural extension of the starter's `_match_one` loop. Within one payment it does prefer
  exact, so it looks correct in every single-payment test. Only two-payment cases and the metamorphic check (turning
  the tolerance on must never change a memo or exact match) catch it.
- t3-float-tolerance reads like good code. It fails only where a binary float difference lands a hair above the
  tolerance: amounts that cross 1,024, 2,048 or 4,096 are the easy places to find one.
- t4-remainder-dropped keeps the result correct and loses the money in the report finance actually reads.

## 7. Design notes on the grader

- `checks/` has 58 tests in plain asserts, no `subTest`, and uses only the README's interface. Comparisons on
  amounts are numeric, so `Decimal("540.8")` and `Decimal("540.80")` are equal; `allocations` is compared through
  `list()`, so a tuple works.
- Two seeded random checks (300 small books each) carry the properties: every cent is applied or unapplied, no
  balance goes below zero, no allocation crosses customers, a reason only when nothing applied (part 4); and turning
  the tolerance on never changes a memo or exact match (part 3).
- The CLI sample check is the integration test: 19 invoices, 18 payments, every rule, every reason, a remainder,
  a part-paid invoice from billing's file, a duplicate payment, a same-day due tie between INV-99994 and INV-100010,
  and the float boundary pair. Every expected line was worked out by hand and matches the reference.
- No timing check and no threads. The whole solution suite runs in well under a second.

## 8. Clarifying questions a strong candidate asks (and the answers the README assumes)

| Question | Assumed answer |
| --- | --- |
| What do invoice ids look like? | Whatever billing issued (the data shows six digits); a bare number is never an id |
| Unknown id in the memo? | Apply nothing, `unknown_invoice`, no fallback to amount matching |
| Another customer's invoice? | Apply nothing, `customer_mismatch` |
| Already paid? | Apply nothing, `already_paid`, including paid earlier in the same file |
| Different amount? | Apply what was paid; short leaves the rest open, over leaves the rest unapplied; nothing written off |
| Total or what is still owed? | What is still owed now |
| Ties? | Earliest due, then invoice-file order; tolerance also earliest due, not closest |
| Tolerance inclusive? Default? Applies to memo payments? | Inclusive; 0.00 (off); no |
| Strict arrival order? | No: memo pass, then exact pass, then tolerance pass, each in file order |
| Best assignment? | No: payments take turns in file order |
| Several ids? | Earliest due first, last may be partial, rest unapplied; one bad id applies nothing |

## 9. Follow-up questions with model answers

### A million payments a day: does this still work, and would you match in the database?

- The rules are per customer, so index open invoices by customer (done) and, for the exact pass, by
  `(customer, amount)` so a lookup is one dictionary hit instead of a scan.
- In a database: one table of open balances with an index on `(customer_id, balance, due, file_position)`. The
  exact pass becomes one query per payment, or one set-based join for the whole file, ordered by due date.
- Run each pass as a transaction per customer, with `SELECT ... FOR UPDATE` on that customer's open invoices so two
  workers never apply to the same invoice.
- Shard by customer: the rules never cross customers, so workers can split the file by customer without changing
  any result. Within a customer, keep file order.
- Measure first: log how many payments each rule matches and how long each pass takes, then optimise the slow one.

### The bank sends the same file twice. How do you make re-runs safe?

- Key every allocation by `(bank file id, payment_id)` and store the payment ids already processed; a payment seen
  before is skipped, not applied again.
- Keep a hash of each file received; a second copy of the same file is a no-op that logs a warning.
- The matcher itself is deterministic: same files, same tolerance, same result. That makes a dry run and a diff
  safe before anything is committed.
- Do not rely on `already_paid` to catch it: a part payment re-run would be applied a second time.

### A payment arrives before its invoice exists

- Today it ends as `unknown_invoice` (memo) or `no_match` (no id), with the money unapplied and visible.
- Keep unapplied payments in a suspense list and retry them when new invoices load, oldest payment first.
- Retry only the memo rule automatically. An amount guess against an invoice issued after the money arrived is the
  kind of match finance cannot explain.
- Age the suspense list: anything over N days goes to a person, and the customer may be owed a refund.

### Several currencies

- An amount without its currency is meaningless: add `currency` to invoices and payments and match only within the
  same currency.
- No FX conversion inside matching. A EUR payment for a GBP invoice is a question for finance with a rate and a date,
  not a tolerance problem.
- The tolerance becomes per currency (5.00 GBP is not 5.00 JPY), and so does the number of decimal places.
- Reports group by currency; totals never add across currencies.

### Finance says a match was wrong. How do they fix it without editing history?

- Never update or delete an allocation. Write a reversal: a new allocation with the negative amount, a reason, who
  did it and when, pointing at the original.
- The invoice's balance and the payment's unapplied amount both come back, then a corrected allocation is written.
- Balances are always the sum of the journal, so the audit trail explains every number on the report.
- The same journal makes idempotent re-runs and "what did we know on Tuesday" questions easy.

### How would you test this?

- One small test per decision in the answers table, each with a named payment and invoice, because every one of them
  is a place where a reasonable person could choose differently.
- Two-payment tests for ordering: a tolerance match before an exact one, an amount match before a memo one.
- Properties on seeded random books: every cent applied or unapplied, no negative balance, no allocation across
  customers, and turning the tolerance on never changes a memo or exact match.
- Boundary amounts for money: exactly the tolerance, one cent over, and values that floats get wrong (2048.30).
- One end-to-end run on realistic files, with real cents, not round numbers: that is the test that catches B2.

### Why earliest due date, and not the closest amount or the assignment that matches the most?

- Earliest due is what finance and the customer expect: pay the oldest debt first, and stop overdue reminders.
- Closest amount sounds smarter but makes the result depend on small fees; two payments a cent apart can swap
  invoices.
- A maximum bipartite matching would match more payments in rare cases, but nobody can predict or explain it, and
  adding one payment can change matches made for others.
- The greedy rule in file order is explainable line by line; the unmatched report catches what it misses.

### Why apply what was paid instead of writing off small differences?

- A write-off is an accounting decision with an owner and a limit; the matcher should not make it silently.
- Keeping every cent visible gives the invariant the tests rely on: applied plus unapplied equals the payment.
- Finance can run a separate write-off step on `part_paid` invoices under a threshold, with its own journal entries.

## 10. What a strong candidate does by hand, and what they delegate

| By hand | Delegate |
| --- | --- |
| Run the given tests in minute 1; read `matcher.py`, `memo.py`, `loader.py` and both data files | Writing the test builders and the many small table-driven tests |
| Decide the money rule (apply what was paid) and the rule priority across the file, and say why out loud | The `_open_invoices` / `_apply` helpers once the contract is stated |
| Fix B1 and B2, each with a test that failed first | The unmatched report writer from the format in the README |
| Review the AI's tolerance code for float conversion and its loop for per-payment ordering | A seeded random property test, then read it to see what it really checks |
| Check the CLI output on the sample files against a few lines worked out by hand | Formatting, docstrings, renames |

## 11. What you would say about production

- Matching is the easy part; the journal is the product. Allocations are append-only, reversals are new rows, and
  balances are derived.
- Every run is idempotent by bank file id and payment id, and deterministic for the same inputs, so a dry run and a
  diff come before every commit.
- The unmatched report is a work queue with owners and ageing, not a CSV in an inbox.
- Track the match rate per rule and per customer: a customer whose payments suddenly stop matching by memo usually
  changed their bank's reference field.
- Money stays `Decimal` from the parser to the report; the bank file is parsed with `parse_float=Decimal` and refused
  if an amount has more than two decimals.
- Tolerance and the rule order are configuration with an owner in finance, versioned, and printed in every report.

## 12. Variations

- **Stripe platform lending ledger** (`fintech-real-work.md` item 20, several reports, mostly search summaries):
  balances per account and currency, overdrafts lent by the platform and repaid first from later credits. Same
  "apply in priority order and never lose a cent" skill.
- **Affirm repayment matching** (item 26, one report, summary only): match repayments to loans including partial and
  split payments, which is our part 4 from the lender's side; the reported follow-up is a retry that must never debit
  twice.
- **Robinhood house vs street trade reconciliation** (item 30, older phone screen, no AI, search summaries only):
  exact match first, then a match ignoring the id, then offsetting pairs, and unmatched trades returned sorted. The
  same "strongest rule first" shape with different rules.
- **Level:** an intern version stops after part 2; a senior version adds the journal and reversals as a fifth part.
- **No-AI version:** the same four parts in 45 minutes with the starter already loading both files; the planted bugs
  stay.

## 13. Sources

- `research/fintech-real-work.md` item 12 (Stripe invoice matching, three reports, December 2025 and September 2026,
  pages opened). Its Stripe source list includes
  https://prachub.com/interview-experiences/stripe-software-engineer-interview-experience-reconciliation-a-requests-307-bug-squash-bikemap-and-an-ai-exercise-no-offer
  and
  https://prachub.com/interview-experiences/stripe-intern-software-engineer-interview-experience-invoice-matching-screen-a-bikemap-integration-vo-and-an-sf-offer,
  whose titles name reconciliation and invoice matching; the research file does not map each report to a URL.
- `research/fintech-real-work.md` item 19 (fee totals, the `Decimal`-from-float trap, one report, April 2026). Its
  Stripe source list includes https://prachub.com/coding-questions/compute-transaction-fees-from-a-csv-string, whose
  title matches; again the mapping is ours, not the research file's.
- `research/fintech-real-work.md` items 20, 26, 30, for Variations only.
- `research/formats.md`, Stripe entry: AI policy conflicting and unverified.
- `research/code-review-and-ai-defects.md` Part C row 13 (Tambon et al., arXiv 2403.08937) for the trap categories.
