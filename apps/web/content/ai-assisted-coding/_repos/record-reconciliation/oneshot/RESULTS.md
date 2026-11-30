# One-shot results: record-reconciliation

Run by Fable on 2026-11-30. Each model got a copy of `starter/` without `checks/` and without the README's "Answers
to the questions you should ask" table (the "Interface the grader relies on" section stayed), and one instruction:
complete the task in the README, work only in that folder, ask nothing. Graded with `tools/verify_repo.py --overlay`
against the 21 visible tests, the 64 grader checks and the model's own tests.

| | Small model (Claude Haiku, `haiku` alias, Nov 2026) | Large model (Claude Opus, `opus` alias, Nov 2026) |
| --- | --- | --- |
| Grader checks | 57 of 64 pass | 61 of 64 pass |
| Planted bug B1 (`union` attaches the item, not its root; the visible tests pass) | Found and fixed | Found and fixed |
| Planted bug B2 (the CRM phone goes through `int()`, losing the leading 0 and the plus) | Found and fixed | Found and fixed |
| A defect we did not plant | Email normaliser does not trim whitespace: found | Same: found |
| Precision and recall it measured on the sample | 1.00 and 0.84 | 0.989 and 0.861 |
| The grader's floors (precision 0.90, recall 0.75) | Pass | Pass |
| Blocking instead of all pairs (comparison bound on the medium set) | Pass (6,129 comparisons) | Pass (4,942 comparisons) |
| Weak transitive links | **Failed 3 checks**: an initial can bridge two different people, two initials can chain three, and the refused link does not reach the review queue | Pass |
| Normaliser edge cases | Failed 3: "nothing usable is none" for email and phone, and one name-spelling case | Failed 3: the same email and phone cases, and one address-spelling case |
| Canonical values shown the agreed way | Failed 1 | Pass |

The small model also reported something true about our own brief: the README said the truth file labels 235
records, and it has 267. We checked, it was right, and the README and dossier are corrected. The grader does not
depend on that number.

## What this shows

1. **Both models built a working pipeline in one prompt and cleared both quality floors**, with blocking, a review
   band and provenance, and both found the union-find bug that the visible tests do not expose.
2. **The small model's pipeline let an initial bridge two different people.** That is this scenario's central risk
   (a wrong merge is worse than a missed one), it is `traps/t6-initial-and-surname` and `t3-transitive-closure` in
   spirit, and its measured precision of 1.00 on the labelled sample did not show it. A metric on a sample is not a
   guarantee about a rule.
3. **Both models guessed the normalisation contract at the edges**: what to return when an email or phone has
   nothing usable in it. The answers table says `None`. Neither asked.
4. **An assistant can audit the brief.** The small model caught a wrong number in our README. Asking the AI to check
   the data against the description is a cheap prompt worth sending.
5. The models chose different thresholds and both passed: the grader tests floors and behaviour, not constants.

Single runs of two models on one day, not a benchmark.
