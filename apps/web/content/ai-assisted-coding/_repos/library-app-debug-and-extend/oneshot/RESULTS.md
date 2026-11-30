# One-shot results: library-app-debug-and-extend

Run by Fable on 2026-11-30. Each model got a copy of `starter/` without `checks/`, without the README's "Answers to
the questions you should ask" table and (a slip in the setup script, since fixed) without the README's "Interface
the grader relies on" section. One instruction: complete the task in the README, work only in that folder, ask
nothing. Graded with `tools/verify_repo.py --overlay` against every visible test, every grader check and the
model's own tests.

| | Small model (Claude Haiku, `haiku` alias, Nov 2026) | Large model (Claude Opus, `opus` alias, Nov 2026) |
| --- | --- | --- |
| Grader checks | 51 of 51 pass | 50 of 51 pass |
| Failing check | none | `test_search_text_up_to_100_characters_is_accepted` (see below) |
| LIB-212 root cause | Found both defects: summary computed before the branch filter and search; overdue summed over the current page | Same two defects |
| First suspicion | Named `api.py`; ruled out the earlier ticket and `metrics.py` | Named `api.list_books`; ruled out the front end and the earlier change |
| Decisions it made without asking | Search covers title and author; case and accents ignored; every word must match; blank means All; AND between filters and the branch picker; unknown dropdown value is a 400; text over 100 characters is a 400 | The same, plus control characters rejected and `all` accepted as "no filter" |
| Its own regression tests | Put the bug back in a copy twice (ignore every filter; ignore only the new ones): its tests failed both times | Same proof, 8 and 7 failures |
| Mutation check (does `tests/` fail when the summary is computed before the filter?) | Pass | Pass |

## What this shows

1. **Both models finished the scenario from one prompt**, including the "debug the wrong number" part, and both went
   to the right layer at once. The research reports a candidate suspecting the front end first; a model reading the
   code does not make that mistake here.
2. **Neither model fell into any of the seven traps** (filter only the loaded page, OR between dropdowns, duplicated
   filter that drifts, summary after pagination, case-sensitive search, changed response shape, blind regression
   fixture).
3. **Every open product question was decided silently.** Both models picked sensible answers and wrote them in
   `DECISIONS.md`, and they happen to match the answers table. In a live round those are the questions the
   interviewer is waiting to hear. The models never asked one.
4. **The one failure is a boundary the brief never states** (how long the search text may be, and whether the limit
   counts the text as typed). The answers table gives it.

Single runs of two models on one day, not a benchmark.
