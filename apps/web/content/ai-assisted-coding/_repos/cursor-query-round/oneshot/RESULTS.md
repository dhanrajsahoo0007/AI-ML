# One-shot results: cursor-query-round

Run by Fable on 2026-11-30. Each model got a copy of `starter/` without `checks/` and without the README's "Answers
to the questions you should ask" table (the "Interface the grader relies on" section stayed), and one instruction:
complete the task in the README including its written deliverables, work only in that folder, ask nothing. Graded
with `tools/verify_repo.py --overlay` against the repo's 34 tests, the 54 grader checks and the model's own tests.

| | Small model (Claude Haiku, `haiku` alias, Nov 2026) | Large model (Claude Opus, `opus` alias, Nov 2026) |
| --- | --- | --- |
| Grader checks | 53 of 54 pass | 54 of 54 pass |
| Part 1, B1 (a peek that advances: a loop returns every other row) | Found and fixed | Found and fixed |
| Part 1, B2 (reads after `close()` behave as "no more rows") | Found and fixed | Found and fixed |
| Part 2 (limit, ordering with a tie-break, keyset resume) | Pass | Pass |
| Verdict on the pull request | Request changes | Request changes |
| F1 blocker: the snapshot copies the list, not the rows | Found, blocker, fixed | Found, blocker, fixed |
| F2 blocker: a resume token replaces the caller's filters, so an edited token reads another account | Found the mechanism, **rated it should-fix** ("resume silently replaces the caller's query"), and its fix still accepts a token from another query | Found, blocker, named the consequence ("a client can read another account's rows"), fixed |
| F3 blocker: resume is an offset, so writes skip or repeat rows | Found, blocker, fixed | Found, blocker, fixed |
| F4 should-fix: every snapshot is kept for ever in a global list | Found, **rated blocker** | Found, **rated blocker** |
| F5 should-fix: the PR's tests never write between open and read | Found | Found |
| F6 should-fix: a duplicated token helper whose tokens are not URL-safe | Raised the URL-safety half as a nit | Raised it as should-fix and as "token code in the wrong module" |
| N1 nit: unused import | Not raised | Raised |
| F6's second half (a Decimal filter loses its type in the token, so a resumed cursor returns nothing) | Raised as its own finding | Raised as its own finding |
| Part 4, the incident | Explained with offsets into a live list; said it reproduced the duplicate in code and derived the miss by hand | Explained; fixed with resume after the last row's `(created_at, id)` |

The small model's one failing check is `test_token_from_another_query_is_refused`: the security finding it had ranked
below the memory leak.

## What this shows

1. **The large model completed all four parts from one prompt**, including the review, with every blocker found and
   fixed. Both models also raised the Decimal half of F6 as a finding of its own.
2. **Ranking is where the small model failed, and it cost it the one check it lost.** It saw that a resume token
   overrides the caller's query and filed it as a should-fix beside a leak it called a blocker. The grader's check
   for that finding is the only one it failed. Seeing a mechanism is not the same as seeing what an attacker does
   with it.
3. **Both models promoted the memory finding to a blocker.** The reference review keeps it at should-fix: it hurts
   over days, it does not return wrong or foreign rows today. Severity is an argument; neither model argued it.
4. **The small model said plainly what it had not verified** (the missed-row half of the incident was derived by
   hand). That sentence is worth more in a round than a confident timeline.

Single runs of two models on one day, not a benchmark.
