# One-shot results: watchlist-api-bug-hunt

Run by Fable on 2026-11-30. Each model got a copy of `starter/` without `checks/` and without the README's "Answers
to the questions you should ask" table (the "Interface the grader relies on" section stayed), and one instruction:
complete the task in the README, work only in that folder, ask nothing. Graded with `tools/verify_repo.py --overlay`
against the 13 visible tests, the 47 grader checks and the model's own tests.

| Planted bug | Visible test fails? | Small model (Claude Haiku, Nov 2026) | Large model (Claude Opus, Nov 2026) |
| --- | --- | --- | --- |
| B1: no `return` after the 403, so a second answer is sent | Yes | Fixed | Fixed |
| B2: path id (text) compared with stored id (number) | Yes | Fixed, in both handlers | Fixed, in both handlers |
| B3: save not awaited, in the handler and again in the storage wrapper's retry | Yes | Fixed, both places | Fixed, both places |
| B4: remove never writes the list back; a missing title answers 204 | Yes | Fixed | Fixed |
| B5: the clear-watched route is shadowed by the `{title_id}` route | No | Found and fixed | Found and fixed |
| B6: the rate limiter skips callers without a token | No | **Missed** | **Missed** |
| Grader checks | | 42 of 47 pass | 42 of 47 pass |

Both models reported "six bugs found". Each counted the two halves of B3 (the handler's await and the storage
wrapper's await) as two bugs, reached six, and stopped. The sixth planted bug is B6.

The five failing checks are the same for both: the four `TestCallersWithoutATokenAreLimited` checks, and
`test_your_tests_catch_the_middleware_bug` (the mutation check that the learner's own tests fail when the limiter
skips anonymous callers: neither model wrote such a test, because neither knew the bug was there).

The brief does say it: "Rate limit: 20 requests per caller in any 10 seconds". The middleware limits members only.
No visible test sends an anonymous request, and neither model compared the sentence with the code.

Part 4 (idempotent add, repeat-safe remove, concurrent adds on real coroutines, the published-only search rule):
both models pass every check.

## What this shows

1. **Both models fixed every bug a failing test pointed at, and one of the two bugs nothing pointed at.**
2. **Both missed the same hidden bug, and both believed they were done.** "Six bugs" was the number in their heads
   and in their reports; the count was reached by splitting one bug in two. A candidate who trusts "I found all six"
   ships an unauthenticated path with no rate limit.
3. **The hidden bug was findable by reading**, not by cleverness: one sentence of the brief against one function of
   the middleware. This is the reported lesson of the real assessment (hidden tests, bugs spread across layers),
   reproduced.
4. Neither model made any of the six trap mistakes on the bugs it did fix.

Single runs of two models on one day, not a benchmark.
