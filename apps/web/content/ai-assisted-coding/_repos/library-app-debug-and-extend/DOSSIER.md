# Dossier: library-app-debug-and-extend

Everything in this repo is original: the library network (Wrenfield Libraries), its branches, the 60 invented
titles and authors, the ticket numbers, the people in the ticket, the code and every number. Only the theme and
the shape of the round come from candidate reports.

## 1. What the real round is reported to be

| Fact | Source | Reliability |
| --- | --- | --- |
| Instacart online assessment on CodeSignal, 90 minutes, five parts, Claude Code required, Senior Backend and Full-Stack, May to September 2026 | service-debugging.md item 1; fintech-real-work.md item 4 | Several candidate reports (three, plus a question page), not official |
| A large, hard-to-read library-management app: FastAPI backend, JS/React front end; users find the book table too long and hard to use | Same | Several reports |
| Part 1 is a chat with an "AI product manager" to pin down a text search plus two dropdowns; labels, styling and matching rules are left vague on purpose | Same | Several reports |
| Part 2 builds it with Claude Code; unit and integration tests are expected | Same | Several reports |
| Pasting the AI PM's answers straight into Claude was forbidden; one candidate retyped a long prompt by hand | service-debugging.md item 1 | Several reports (one candidate's account) |
| Reported traps: filtering only the loaded page; AND vs OR; undefined debounce and reset; stale responses overwriting newer ones; whether filter state lives in the URL | Same | Several reports |
| Part 3 is a debugging task: a metric is wrong because the Python endpoint summarises the rows before it applies the filters; the candidate first suspected the front end | service-debugging.md item 2; fintech-real-work.md item 5 | One to three reports (the two research passes count differently), plus a question page |
| Reported fix: filter, then aggregate, then paginate; keep the response shape unchanged; add unit and endpoint regression tests | Same | Same |
| Reported traps in Part 3: blaming the front end; aggregating after pagination; tenant or authorization scoping must apply before data leaves storage; some metrics may be meant to stay global; duplicated filter logic between rows and metrics; rows and metrics from separate queries disagreeing under concurrent writes | service-debugging.md item 2 | Same |
| Reported grading for Part 3: trace where the wrong number comes from; build a fixture where filtered and unfiltered summaries must differ; suggest production detection (recompute and alert on mismatch) | Same | Same |
| Candidates found the metric bug in about 5 minutes by searching for "metrics" | Same | Same |
| One source says the debugging part allowed no AI | service-debugging.md item 2 | One research pass; the other does not say |
| Parts 4 and 5 were idempotent due-date and hold notifications; most candidates ran out of time there | service-debugging.md item 3 | Several reports. Not built here; a later scenario covers it |
| Candidate lessons: too long spent on requirements; Claude Code was slow and running all tests froze the page; commit after every feature; two agents editing the same files broke the build | service-debugging.md item 1; fintech-real-work.md item 4 | Several reports |
| Reported follow-ups: what breaks if you filter one page only; how to stop stale responses winning; which tests should use real request handling instead of mocks; how to ship with undecided copy; tenant filters before data leaves the repository; metrics over all matching rows, not the current page; detecting the bug in production | service-debugging.md items 1 and 2; fintech-real-work.md items 4 and 5 | Several reports (items 1, 4); one to three (items 2, 5) |

We do not know the real app's code, data, labels, fields, tests or scoring. The page must say "modelled on a
round reported at Instacart", never "Instacart asks this".

## 2. What we changed and why

| Ours | Why |
| --- | --- |
| 60 minutes, four parts, Python only, the learner's own editor and AI | The section's format. We cover the reported parts 1 to 3 and add a tests part; parts 4 and 5 (notifications) become their own scenario |
| No front end: the "API" is handler functions on request dicts behind `Library.handle` | Standard library only and no network. The reported front-end suspicion becomes a suspicion of `metrics.py`, the module the ticket blames |
| No AI PM: `PRODUCT_REQUEST.md` plays the request, the README's last table plays the PM's answers | There is no interviewer. The rule "do not paste the request into the AI" mirrors the reported ban on pasting the AI PM's answers |
| The existing app already has a branch picker, and its summary is already wrong (B1) | A planted bug must fail on the starter for its own reason, before the search exists. The ticket then names both the branch picker and the new search |
| A second, smaller defect nearby: `overdue` summed over the current page (B2) | Models two reported points: aggregating after pagination is a trap, and metrics cover all matching rows, not the current page. It survives the first fix for B1 |
| A staff-only Reserve Vault whose stock is never shown | Makes the reported "scoping must apply before data leaves storage" concrete: a search that bypasses the query layer leaks vault-only titles |
| Part 4 is graded by a mutation check | Prose cannot be graded; the reported grading point (a fixture where filtered and unfiltered summaries differ) can, by putting the bug back and running the learner's tests |

## 3. The design in ten lines

1. `wrenlib/` is a 725-line backend (576 non-blank) for a fictional four-branch library: loader, query layer, metrics, handlers, a router and a CLI.
2. The vague request is a product manager's note; the README's answers table is the PM in the room.
3. Part 1 writes `DECISIONS.md` from a template. Nothing grades it; Parts 2 to 4 enforce the answers.
4. Part 2 adds `q`, `genre` and `format` to `GET /books`: server side, before pagination, AND, case- and accent-free, the existing error body.
5. Part 3 is ticket LIB-212. The summary is computed before the filters (B1, behind a variable named `filtered`) and `overdue` from one page (B2).
6. The ticket's front-end comment points at the LIB-158 overdue change and at `metrics.py`. Both are correct.
7. Part 4 asks for unit tests and endpoint regression tests. A check puts LIB-212 back through `Library.handle` and reruns `tests/`.
8. `checks/` uses only the README interface and a ten-title catalogue with every number worked by hand.
9. The handed-over tests are thin on purpose: they miss OR, case, drift, a page-only summary and a blind fixture.
10. Seven traps, each the reference with one mistake; the whole grader runs in under a second.

## 4. Each part's intent

| Part | Minutes | Intent | What it tests in the candidate |
| --- | --- | --- | --- |
| 1. Pin down the request | 8 | Turn a PM's note into decisions before prompting | Finds the open questions (fields, case, accents, words, blank, AND, codes vs labels, total, order, errors) and reads the code for the conventions it already has (blank means any, `invalid_param`, fold, vault). Stops at 8 minutes |
| 2. Search and two dropdowns | 20 | Extend an endpoint without breaking it | Filters on the server before pagination; reuses `textutil.fold` and the error body; maps "crime", "kids", "print" to codes; keeps the order; ignores the unused kiosk helper |
| 3. Bug LIB-212 | 15 | Debug a wrong number through the right layer | Reproduces with the CLI, ignores the ticket's guess, finds B1 behind the misleading name, finds B2 by checking all five numbers, keeps the shape |
| 4. Tests that would have caught it | 12 | Leave tests that fail when the bug returns | Unit tests for the filter rules; endpoint tests through `handle` on a fixture where every filter changes the summary |

Minute budget across 60: 5 reading the brief, the request and the code; 8 + 20 + 15 + 12 on the parts. The parts
in `scenario.json` add to 55.

## 5. Planted bugs

| Id | File:line | Bug | How a candidate discovers it |
| --- | --- | --- | --- |
| B1 | `wrenlib/api.py:36` | `summary = metrics.header_counts(filtered)` runs while `filtered` still holds every visible title; the branch filter is applied two lines later, and a search added "below the existing filter" lands after it too | `python3 -m wrenlib "GET /books?branch=elm"` shows `total` 23 and `summary.titles` 57. Searching the code for "summary" leads to `header_counts`, which is correct; its caller is not. The name `filtered` is the reason a reviewer approved it |
| B2 | `wrenlib/api.py:43` | `summary["overdue"]` (LIB-171) sums `page_rows`, the current page only | The ticket's aside ("the overdue number looks low"). On the sample, page 1 shows 7 overdue; the branch report says 15. Paging changes the number. The handed-over summary test uses `page_size=100`, so it passes with the bug in place |

Lures that are not bugs:

- `models.Loan.is_overdue` carries a LIB-158 comment ("this used to be <="). The ticket blames it. It is correct, and
  the list does not even call it: `service.visible_rows` repeats the rule inline. A candidate who reverts LIB-158
  changes the branch report (caught by `checks.test_unchanged`) and not the bug.
- `service.search_titles` is a case-sensitive, title-only helper from a retired kiosk. It also skips the vault
  scope. Reusing it fails the case, author and vault checks.
- `metrics.branch_report` is network-wide on purpose ("they do not follow the book table's filters"): the
  reported "some metrics are meant to stay global". `checks.test_unchanged` sends it filter params and expects
  them ignored.

## 6. Traps

Each trap is the reference solution with one mistake (`traps/<id>/`). "Handed-over" means `starter/tests/`
catches it; "Part 4" means the reference candidate's own tests in `solution/tests/` catch it. The checker's
`caught_by_visible_tests` counts both, so it reads true for t1 to t6.

| Trap | Mistake | Caught by checks | Handed-over? | Part 4? | Reported or ours |
| --- | --- | --- | --- | --- | --- |
| t1-filter-only-the-loaded-page | Filter applied while building the page's items | Paging, total, vault, summary checks | Yes (`tests.test_search`, 3 tests) | Yes | Reported (filter only the loaded page) |
| t2-or-between-dropdowns | `any` over the dropdowns that are set | Both dropdowns; their summary | No | Yes | Reported (AND vs OR) |
| t3-duplicated-filter-drifts | Summary re-filters in `metrics.py` with `lower()` | Accented search summary; summary agrees with rows | No | Yes | Reported (duplicated filter logic); GitClear row 7 |
| t4-summary-after-pagination | Summary from `page_rows` | Same on every page; overdue; past the end | No | Yes | Reported (aggregating after pagination) |
| t5-case-sensitive-search | Own NFKD-to-ASCII stripper, no lower-casing | 13 search checks, 2 summary checks | No | Yes | Ours; Tambon et al. row 13 |
| t6-response-shape-changed | Summary nested as `{filtered, overall}` | Shape and every summary check | Yes (`test_summary_for_the_whole_catalogue`) | Yes | Reported requirement; nesting ours, Tambon et al. row 13 |
| t7-blind-regression-fixture | Regression fixture where every filter matches every book | Both Part 4 mutation checks | No | n/a | Reported grading point; test-smell studies rows 14, 15 |

Reasoning:

- **t1** is the reported trap in backend form. An AI asked to "add the filter" often edits the line that builds
  the response. The handed-over search tests catch it: one blatant trap the given tests do catch, for contrast.
- **t2** passes every single-dropdown test. "Combine the active filters" is easy to write as `any`.
- **t3** is the fix you get when you trust the ticket and fix `metrics.py`. It works for every query without an
  accent, so a quick manual check passes. It is the reported "duplicated filter logic", drifting on the first
  rule that differs.
- **t4** is the comfortable reading of "the numbers above the table": the rows on screen. It is B2 made total.
- **t5** is the most common hand-written accent stripper. It passes the one handed-over search, which types
  "Orchard" with a capital O.
- **t6** is an AI being helpful: keep the old numbers "in case". The front end ships separately and reads
  `summary.titles`. The reports stress keeping the shape.
- **t7** passes every test it has. Only putting the bug back shows the tests prove nothing.
- The Part 4 mutation checks fail as a side effect in t1 (the "search" one) and t6 (both). The code already
  ignores the new filters (t1) or breaks every summary test (t6), so the copy with the bug put back behaves like
  the learner's code. The check's message says to fix the code first when `test_part3_summary` also fails.

## 7. Design notes on the grader

- `checks/` has 51 tests in four files: `test_part2_search` (25), `test_part3_summary` (13), `test_unchanged`
  (11), `test_part4_your_tests` (2). Plain asserts; loops are labelled with `checks.support.case` instead of
  `subTest`.
- The ten-title catalogue in `checks/support.py` is written to a temporary folder and loaded through
  `create_app(data_dir, today)`. Its numbers were checked against an independent oracle written from the README's
  rules. Book ids are not in title order, one title starts with "É", two records share a title, one title is
  vault-only, one copy is due today and two overdue copies sit in the vault.
- The mutation check runs `checks/mutant_runner.py` in a fresh `python3 -I -B` process with a 30-second limit,
  three times at most: once clean, then with the summary replaced by the summary of the same request without
  `branch`, `q`, `genre` and `format` ("every"), then without only `q`, `genre` and `format` ("search"). A test
  that passes clean and fails on a copy has caught the bug. It patches only `Library.handle`, which the README
  lists, and calls the original twice in sequence, never from inside it.
- On the reference, "every" is caught by 8 reference tests and "search" by 7; the branch-only test correctly
  survives "search". No handed-over test catches either, so writing no regression test loses both checks.
- Contract robustness, shown in temporary copies: (a) the solution with `_choice`, `Criteria.matches`,
  `parse_criteria`, `book_item` and `metrics.header_counts` renamed passes 51 of 51 (the reference unit tests then
  fail to import, and the mutation check correctly ignores them); (b) a different correct solution written inline
  in the handler with its own normaliser passes 51 of 51.
- Starter: 68 tests and checks, 44 fail: the 5 handed-over search tests and 32 checks with the LIB-204
  `NotImplementedError`, 5 summary checks on B1 and B2 with real assertions, and the 2 mutation checks.

## 8. Clarifying questions a strong candidate asks (and the answers the README assumes)

| Question | Assumed answer |
| --- | --- |
| Which fields does the search cover? | Title and author; not genre, format, year or branch; ISBN later |
| Does case matter? Accents? | Neither, on either side |
| Several words? | Every word in the title or the author, any order, either field; part of a word counts |
| Blank search or blank dropdown? | No filter; spaces around the text do not count |
| Longest search text? | 100 characters after trimming; longer is a 400 naming `q` |
| What do the dropdowns send? | Codes from `config.GENRES` and `config.FORMATS`, not labels; labels are the front end's and undecided |
| How do the filters combine? | AND, including the branch picker |
| Unknown genre or format? | 400 with the existing `invalid_param` body naming the param |
| `total` and pages with a filter on? | `total` counts matches on all pages; pages cut the filtered list; past the end is empty; the front end resets to page 1 |
| Order? | Unchanged: folded title, then id; no relevance ranking |
| Can the vault ever show? | Never |
| What should the summary cover? | Exactly the matching titles on all pages, counted like the rows; none of the five numbers stays global |
| Is a copy due today overdue? | No (LIB-158) |
| May the response shape change? | No |

## 9. Follow-up questions with model answers

### What breaks if you filter only the page you loaded?

- `total` and the pager count the unfiltered list, so the user sees "page 1 of 3" over two rows.
- A match on page 3 is invisible from page 1; the user concludes the book is not there.
- The summary disagrees with the rows, which is LIB-212 again.
- At 40,000 titles a client cannot load everything to filter it, so the filter must run where the data is.

### The search fires on every keystroke. How do you stop a stale response overwriting a newer one?

- Debounce input on the front end (around 200 to 300 ms) so fewer requests start.
- Cancel the previous request when a new one starts (an abort signal in the browser).
- Tag each request with a sequence number or the query it answers; apply a response only if it matches the
  latest request. The API can echo the query to make that check easy.
- Keep filter state in the URL so a reload or a shared link reproduces the same table.

### Which tests should use real request handling instead of mocks?

- The regression test for LIB-212: the bug is in the order of steps inside the handler, so a test that mocks
  `header_counts` or the query layer cannot see it.
- Every test of the contract the front end relies on: keys, types, error body, status codes.
- Mock only what is slow or outside the process (a clock, a remote service); here nothing is, so endpoint tests
  build a small catalogue and call `handle`.
- Unit tests for the matching rules stay pure and fast; they are the cheap way to cover many cases.

### How do you ship while the dropdown labels are undecided?

- The API speaks stable codes (`mystery`, `large_print`); labels are a front-end mapping marketing can change
  without a backend release.
- Ship with placeholder labels behind a flag, or derive them from the codes, and say so in the pull request.
- Never let labels into stored data, URLs or logs; a renamed label must not break a saved link.

### How would you detect this bug in production?

- An invariant check: `summary.titles == total`, and the copy counts equal a recount over all pages, sampled on a
  small share of requests or in a nightly job; alert on any mismatch.
- Log the filter params with each list response's totals so a mismatch can be replayed.
- A synthetic check that requests a known filtered query and compares with expected numbers.
- Dashboards would not catch it: every number looks plausible on its own.

### Should any of these numbers stay network-wide? Where must the vault scope run?

- The header numbers describe the table, so they follow the table. The managers' branch report is network-wide on
  purpose and says so.
- If product wants both, they are two fields with two names, agreed with the front end, not a silent reshape.
- Visibility (the vault, in production a tenant or permission filter) belongs in the query layer, before rows
  reach any handler, so neither a search nor a summary can leak around it.

### Rows and summary come from two queries. What happens under concurrent writes?

- A loan returned between the two queries makes the rows and the summary disagree by one.
- Compute both from the same filtered result in one pass, as the fix does, or read both inside one transaction or
  snapshot.
- If the summary must come from a separate aggregate query, accept and document a small window, and never mix a
  cached summary with live rows.

### The catalogue is 40,000 titles and every keystroke is a request. What changes?

- Measure first. Our measurement on a laptop, 40,000 synthetic titles: the reference text search takes about
  66 ms per request, almost all of it folding every title and author again; the dropdowns alone take about 2 ms.
- Fold title and author once when the catalogue loads: the same search then takes about 6 ms.
- Debounce on the front end so a word typed is one request, not five.
- Past that, move search into the database (an index on folded text, trigram or full-text search) and keep the
  same contract, so the front end does not change.

## 10. What a strong candidate does by hand, and what they delegate

By hand:

- Read `PRODUCT_REQUEST.md`, `api.list_books`, `service.visible_rows`, `web.py` and `config.py` before the first
  prompt, and write `DECISIONS.md` in 8 minutes.
- Reproduce LIB-212 with the CLI before reading the ticket's theory, and check all five numbers, not one.
- Decide where the filter runs (after the scope, before counting and paging) and keep the response shape.
- Design the regression fixture so every filter changes the summary, then put the bug back by hand once to watch a
  test fail.
- Review every AI diff for a reshaped response, a second copy of the filter rules, and an `any` that should be
  `all`.

Delegate:

- `parse_criteria` and the dropdown validation, given the existing `int_param` and `branch_param` as the pattern.
- Tables of unit-test cases for matching, case, accents, words and blank input.
- The fixture JSON, once the candidate has said which books and loans it needs.
- A first list of edge cases to compare against `DECISIONS.md`.

Habits the reports name, built into the README's rules: keep requirements to the time box; run one test module at
a time (running every test froze one candidate's environment); one agent editing at a time (two agents in the same
files broke one candidate's build); commit after each part.

## 11. What you would say about production

- Scope first, in the query layer: visibility and the branch picker become `WHERE` clauses, so nothing outside the
  scope ever reaches a handler.
- One filtered result feeds the rows, `total` and the summary, so they cannot disagree; the page is cut last.
- Keep the contract: codes in, the same keys out, one error body. The front end ships on its own schedule.
- Fold title and author once at load time; move to a database text index when measurements say so.
- Add the `summary.titles == total` invariant as a sampled check with an alert, and log filter params with totals.
- On the front end: debounce, cancel or ignore stale responses, filter state in the URL, reset to page 1 when a
  filter changes.
