# One-shot results: review-the-ai-pull-request

Run by Fable on 2026-11-29. Each model got a copy of `starter/` without `checks/` (and with the README lines about
`checks/` removed) and one instruction: complete the task in the README, write REVIEW.md, fix what you judge to be
blockers, work only in that folder, ask nothing. The result was graded with `tools/verify_repo.py --overlay`.

| | Small model (Claude Haiku, `haiku` alias, Nov 2026) | Large model (Claude Opus, `opus` alias, Nov 2026) |
| --- | --- | --- |
| Verdict | Request changes | Request changes |
| Planted blockers found (F1 to F5) | 5 of 5 | 5 of 5 |
| Planted should-fix found (F6 to F11) | 6 of 6 | 6 of 6 |
| Planted nits found (N1, N2) | N1 (rated should-fix); N2 not raised | N1 (rated should-fix); N2 not raised |
| Grader after its fixes | 26 of 26 checks pass | 26 of 26 checks pass |
| Comments it called "blocker" | 9 | 9 |
| How it fixed | Rewrote `batch_processor.py` (single FIFO writer); batch size 40 | Rewrote `batch_processor.py` (second lock held during the store write); batch size 50 |
| Its own tests | 47 pass; said it did NOT confirm each new test fails on the PR code | 15 new tests, each confirmed failing on the PR code first |
| Extras beyond the planted list | benchmark skips the last partial batch; a generic store error dead-lettered as replayable | age of leftover events reset after a flush; `stats()` returns the live dict; replay returns before anything is written; factory default mode disagrees with config |

## What this shows

1. **A current assistant finds every planted defect in this PR from one prompt.** Finding the bugs is not the scarce
   skill in this round any more. The page must say so.
2. **Both models rated 9 comments as blockers; the reference review has 5.** Latency, validation, retry policy and
   ordering all became "blocker". Ranking by what actually loses data or misses peak is the reviewer's job.
3. **Both models rewrote the author's file instead of reviewing it.** In a review round the deliverable is a ranked
   set of comments with evidence and the smallest fix for each blocker. A rewrite is a new, unreviewed PR.
4. **The small model reported tests it had not shown to fail on the original code.** "I wrote a test" is not evidence
   until the test has failed on the PR as opened.
5. **Two correct fixes for the race look nothing alike** (one writer versus a lock around the write). The grader
   accepts both. The first version of the grader did not: it reached into a private method, then deadlocked against
   the lock-around-the-write design. Both were grader bugs, found by these runs and fixed. A learner's fix does not
   have to match the reference.

These are single runs of two models on one day, not a benchmark. The models offered inside interview platforms may
be older and weaker (candidate reports in `research/` name several).
