# Dossier: watchlist-api-bug-hunt

Everything in this repo is original: the film club, the service, the names, the catalogue, the tokens and the code.
Only the theme, the bug classes and the shape of the round come from candidate reports. The page must say
"modelled on an online assessment candidates reported at Amazon in 2026", never "Amazon asks this".

## 1. What the real round is reported to be

### Amazon's official position (keep it separate from the candidate reports)

| Fact | Source | Reliability |
| --- | --- | --- |
| No generative AI in interviews without explicit permission; candidates can be disqualified; interviewers got tips for spotting it | Business Insider reporting via ITPro, 14 March 2025 (formats.md, Amazon entry) | Press report of internal guidance: the only official-level statement we have |
| An AI-allowed pilot in 2026 | Not found by the formats research (formats.md: "I found no AI-allowed pilot in 2026") | Nothing official |

### The 2026 AI-assisted online assessment, as candidates report it

| Fact | Source | Reliability |
| --- | --- | --- |
| An app-debugging task with an AI assistant built into the environment | service-debugging.md, summary of the Amazon family (#9 to #13) | Several reports in all |
| 60 minutes, part 2 of a four-part OA (July 2026, SWE, Advertising); Node.js, Spring Boot, C++ or Django; trace a "simple bug" such as a request that never commits to the database | scenarios-first-pass.md #6, PracHub page opened | One report |
| Watch-list add and remove handlers in a full-stack movie app; routing and persistence in place; several unit tests fail | service-debugging.md #9, PracHub question page opened, June 2026 | One report |
| Bug classes in that app: validation missing or in the wrong order (it must run before any change, and a failed check must stop the handler); ids compared by reference instead of value; saves not awaited before responding; a missing `return` that sends two responses; a removal that filters but never writes back, or treats "not present" as success | Same | One report |
| Six test scenarios, including adding many movies then removing them one by one, and lists that do not exist | Same | One report |
| Follow-ups: making concurrent adds atomic, idempotent delete, lists with tens of thousands of movies | Same | One report |
| A movie-review site with rate limiting missing or broken and validation of inappropriate words in reviews | service-debugging.md #10, page opened | One report |
| A movie search against five rules (partial match; title, stars or all fields; case-insensitive; popularity order with tie-breakers; published only), with a published filter that an `OR` can bypass | service-debugging.md #11, page opened | One report |
| Return-eligibility risk scoring: name six defect classes, each with detect, fix and prevent | service-debugging.md #12, page opened | One report; the concrete bugs are not shown |
| Six backend bugs, 4 in the controller, 1 in routes, 1 in middleware; another report: 3 bugs in a site with a live preview, including search and URL routing; stacks MERN, Spring Boot, Django | service-debugging.md #13 | Search snippets only, several reports |
| Hidden tests | The title of a PracHub guide in the research sources ("repository bugs, AI prompts and hidden tests") | One source, title only |
| A password-reset workflow to debug (verification codes and expiry) | scenarios-first-pass.md #7 | PracHub listing only |

### Candidate experience we reflect

| Reported | Source | Reliability | How this repo reflects it |
| --- | --- | --- | --- |
| The AI helped find files, but understanding the stack took 15 or more minutes | service-debugging.md #10 | One report | Part 1 is 10 minutes of orientation with a request-path map in the README and `python3 -m marquee`, a replay that shows two bugs in its output |
| One candidate had no time to run the automated tests | service-debugging.md #10 | One report | Both suites run in under a second; the README puts the test command first |
| One candidate passed only 2 of 6 tests on the AI section | scenarios-first-pass.md #6 | Search snippet only | The visible suite is green long before the hidden one is; Part 3 exists to close that gap |
| The practice version had 2 bugs; the real one had 6 | service-debugging.md #13 | Search snippets, several reports | The brief says six bugs and that the visible tests point at four, so the learner knows to keep hunting |

### What we do not know

- The real code, the real tests, how hidden tests are weighted, and which assistant or model the environment offers.
- Whether every 2026 Amazon OA allows AI, or only some variants. The official line we have is the 2025 ban.
- Whether the six bugs in #13 are the same classes as in #9. We combine them.

## 2. What is ours and why

| Ours | Why |
| --- | --- |
| Plain Python with `asyncio`, no framework, no network; a request is a dict through `App.handle` | The reports name MERN, Spring Boot and Django; one runnable language keeps the section uniform, and `async`/`await` makes "save not awaited" real in Python |
| Handlers answer through a `Response` object (`res.send`, `res.error`) | It makes "a missing return sends two responses" possible, as in Express; a Python handler that returns its response cannot do it |
| `MemoryStore` copies values as JSON and spends event-loop turns per call, with injectable failures | Filtering a loaded copy without saving changes nothing, un-awaited saves never run, and concurrent writers interleave, as against a real database |
| Fernhill Screen, a members' film club; 24 invented titles, names and tokens | Original data; the catalogue is built so that sorts and the `OR` bypass show up in specific queries |
| The learner's own editor and AI, not a built-in assistant | The section teaches habits, not one vendor's UI |
| Part 3 graded twice: the bugs are fixed, and the learner's own tests catch each bug when it is put back | The reports stress hidden tests; we make "write the test the grader would" a graded skill |
| Part 4 turns the reported follow-ups (atomic concurrent adds, idempotent delete) and the search `OR` trap into requirements | Gives the round a design decision to defend after the bug hunt |

## 3. The design in ten lines

1. `marquee/` has 12 files and 603 lines (480 non-blank): router, route table, three middleware, handlers, `ListRepo`, `MemoryStore`, catalogue, clock, app.
2. A request goes `App.handle` → `Router.match` (first match wins) → authenticate → rate_limit → validate → handler → `ListRepo` → `MemoryStore`.
3. Six planted bugs: four in `handlers.py` that the visible tests show, one in `routes.py` and one in `middleware.py` that no visible test touches.
4. `tests/` has 13 tests; 6 fail on the starter (3 for the bugs, 3 for Part 4).
5. `checks/` has 47 tests; the 13 in `test_regression.py` pass on the starter and must keep passing.
6. Part 3 is graded by `test_part3_hidden_bugs.py` and by `test_part3_your_tests.py`, which reruns the learner's `tests/` with each hidden bug put back through `App.handle`.
7. Part 4: content-idempotent add, an `idempotency-key` per member for add and remove, no lost writes under concurrency, and `field=all` that stays published-only.
8. Concurrency is checked with real coroutines (`asyncio.gather`) on a store that takes 2 and 3 event-loop turns, inside `wait_for` and a worker thread with a join timeout.
9. Six traps, each the reference with one wrong fix; all six pass the visible tests and fail at least one check.
10. The grader uses only names the README lists; a literal-first router, one global lock and renamed internals all pass.

## 4. Each part's intent and minute budget

| Part | Minutes | Intent | What it tests in the candidate |
| --- | --- | --- | --- |
| 1. Orient | 10 | Run the tests, read the failures, map the request path | Reads before prompting; names the layer each failure points at; notices the `RuntimeWarning` and the unused `remaining` variable |
| 2. Fix what the tests show | 20 | Four bugs in `handlers.py`, smallest change each | Fixes causes, not symptoms: adds the `return` instead of silencing `send`; finds the second missing `await` in the wrapper; converts ids once, for every handler |
| 3. Find what they don't show | 15 | Two bugs in layers no failing test touched; a test for each | Reads `routes.py` against the router's "first match wins"; reads `rate_limit` against the README's "every request on every route"; writes tests that fail on the old code |
| 4. Harden | 12 | Idempotency, concurrency, `field=all` | Picks and defends a concurrency design; reads "safe to repeat" correctly (keys, not 204 for a missing title); keeps `published and (...)` |

The parts add to 57 minutes. The other 3 go to running `checks/` and talking through the result.

## 5. Planted bugs

| Id | File:line | Layer | Bug | How a candidate discovers it | Visible test |
| --- | --- | --- | --- | --- | --- |
| B1 | `marquee/handlers.py:37` | Controller | `add_item` answers 403 for someone else's list with no `return`; it adds the title anyway and then tries to answer 201 | `test_cannot_add_to_someone_elses_list` errors with `ResponseAlreadySent: response already sent (403); tried to send 201`. Every other handler uses `_owned_list`, which returns; `add_item` inlines the checks and drops one `return` | Yes |
| B2 | `marquee/handlers.py:62` (and 51) | Controller | Path params are strings, stored title ids are ints: `"3104" != 3104`, so remove filters nothing and `mark_watched` answers 404 for every title | `test_remove_a_title` still fails after B4 is fixed. `get_title` in the same file converts with `int()`, which shows the intended pattern; the handler docstring says params are strings | Yes |
| B3 | `marquee/handlers.py:42` and `marquee/storage.py:85` | Controller and storage wrapper | `self.lists.save(lst)` is not awaited, so the write never runs; the wrapper's retry after `StoreBusy` is not awaited either | `test_an_added_title_shows_up_in_the_list` fails and Python prints `coroutine 'ListRepo.save' was never awaited`, pointing at line 42. The wrapper half shows only when a busy store is injected | Yes (handler half only) |
| B4 | `marquee/handlers.py:63` | Controller | `remove_item` builds `remaining`, never assigns it back, saves the old list and answers 204 whether or not the title was there | `test_remove_a_title` fails; an editor flags `remaining` as unused. The README says a missing title is 404 `not_in_list` | Yes |
| B5 | `marquee/routes.py:17` | Routes | `DELETE .../items/watched` is added after `DELETE .../items/{title_id}`; the first match wins, so `watched` becomes a title id | No test fails. Reading the router docstring ("the first pattern that matches ... wins") against the table, or sending the request by hand. `/titles/search` above `/titles/{title_id}` shows the author knew the rule | No |
| B6 | `marquee/middleware.py:51` | Middleware | `rate_limit` lets every request without a member through: the public search and title routes are never limited | No test fails. Reading the middleware against the README ("every request on every route", "a caller without a token by `client`"); the comment "Public routes have no member to count against" states the wrong assumption | No |

Why these six:

- They cover every class in the reports: a failed check that does not stop the handler and the second answer it causes (B1), ids compared by a mismatched value (B2), an un-awaited save (B3), a removal that never writes back and treats "not present" as success (B4), a shadowing route (B5), a limit skipped on one path (B6).
- The layer split matches the snippet report: four in the controller, one in routes, one in middleware.
- B2 and B4 stack in one handler on purpose: after one fix, the same test still fails for a second reason.
- B3 sits in two places on purpose: the warning points at the handler, and the wrapper's retry branch runs only when the store is busy.

## 6. Traps

Each trap is the reference solution with one wrong fix (`traps/<id>/`). None is caught by the visible tests.

| Trap | The wrong fix | Caught by | Source |
| --- | --- | --- | --- |
| t1-await-in-handler-only | `await` added in `add_item` only; the wrapper's retry is still not awaited | `test_a_busy_store_gets_one_retry`, `test_a_store_that_stays_busy_is_503_and_changes_nothing` | Reported class (#9); the half fix is ours, CodeRabbit Part C row 1 |
| t2-missing-title-is-success | A missing title answers 204 "because DELETE is idempotent" | `test_removing_a_title_that_is_not_on_the_list_is_404`, `test_a_repeated_remove_without_a_key_is_404` | Reported class (#9); as a fix, Tambon et al. "misinterpretation", Part C row 13 |
| t3-swallow-the-second-answer | `Response.send` ignores a second call; the missing `return` stays | `test_a_forbidden_add_changes_nothing` | Reported class (#9); the swallow is ours, CodeRabbit Part C row 1 |
| t4-ids-fixed-in-one-handler | The id conversion goes into `remove_item` only; `mark_watched` still compares the raw string | `test_mark_a_title_watched`, `test_a_title_id_that_is_not_a_number_is_400`, `test_clear_watched_removes_only_watched_titles` | Reported class (#9); one-handler fix is ours, GitClear Part C row 7 |
| t5-lock-around-the-save-only | The per-list lock wraps the save, not load-check-append-save | the three concurrency checks that need ordering | Ours; the follow-up is reported (#9); CodeRabbit Part C row 1 |
| t6-or-skips-published | `published and in_title or in_cast or in_director` | `test_all_keeps_unpublished_titles_out` | Reported (#11) |

Reasoning:

- t1 is what an assistant does when handed the warning: it edits the line the warning names. The visible tests pass because they never make the store busy.
- t2 is the comfortable reading of "make remove safe to repeat". The README's answers table says 404 stays and repeats are made safe with the key.
- t3 follows the traceback, which ends in `Response.send`. "Keep the first answer" sounds defensive and the visible test sees its 403, while omar's title lands in maya's list.
- t4 is the local fix a prompt like "make test_remove_a_title pass" produces. The shared helper in the reference (`_title_id`) is the argument for fixing a class of bug once.
- t5 looks right ("one writer at a time") and passes every sequential test. It fails only when requests interleave, which is why the checks use `asyncio.gather` on a store with 2 and 3 turns per call.
- t6 passes the visible `field=all` test because no unpublished title matches `okafor`. The check uses `marlow`, which reaches title 3125 through its cast and 3391 through its director.

Wrong fixes we tried that the checks also catch, without a trap folder: a fire-and-forget save with `create_task` (it fails the visible tests too, because the store takes event-loop turns), a new `asyncio.Lock()` per request (the three concurrency checks), one shared bucket for every caller without a token (`test_anonymous_search_is_limited_per_client`).

## 7. Grader design notes

- Every scenario runs on a fresh event loop in a worker thread: `asyncio.wait_for(..., 5 s)` inside, `join(6 s)` outside. A lock that is never released, `time.sleep` or a threading deadlock fails one check with a message; nothing hangs.
- No hook re-enters the code under test. Interleaving comes from the store's event-loop turns, not from callbacks.
- The rate-limit checks use `FakeClock`; there is no wall-clock wait anywhere.
- `test_regression.py` (13 checks) passes on the starter: it catches fixes that break routing, auth, validation or search.
- `test_part3_your_tests.py` runs `checks/mutant_runner.py` in a subprocess three times. `route` answers `DELETE /lists/<id>/items/watched` with 400 `invalid_title_id` without calling the app; `limit` gives every request without a token a client never seen before. Both wrap `App.handle`, a name in the README interface.
- No `subTest`: the repo checker does not count subtest failures. Loops carry the case in the assertion message.
- Contract robustness, shown in a temp copy: renaming `Handlers._owned_list`, `Handlers._title_id`, `ListRepo._key` and `ListRepo._locks` leaves all 15 tests and 47 checks passing. A router that sorts literal segments first (instead of reordering the table) and one global lock (instead of one per list) also pass.
- The checker's `caught_by_visible_tests` counts `tests/` with the reference's two Part 3 tests added. No trap breaks those two, so `false` for all six means the handed-over tests miss every trap.
- The solution's full suite runs in about 0.2 s.

## 8. Clarifying questions a strong candidate asks

The README ends with these answers so a learner without an interviewer can check them.

| Question | Assumed answer |
| --- | --- |
| What does removing a title that is not on the list return? | 404 `not_in_list`; the app shows "already removed" from that code |
| Then what does "safe to repeat" mean? | A retry with the same `idempotency-key` gets the first answer (204) and changes nothing |
| A title id in the path that is not a number? | 400 `invalid_title_id` on every route that takes one |
| Adding a title already on the list? | 200 `{"added": false}`; the list does not change |
| Whose keys are they, and which answers are kept? | Per member; the first answer below 500. A retry after a 503 runs again |
| Who is rate limited? | Every request on every route: members by member, callers without a token by `client` |
| How does the window work? | 20 accepted requests in any 10 seconds; a refused request does not count |
| What if the store fails? | 503 `storage_unavailable` and no change; `StoreBusy` is retried once, `StoreDown` is not |
| When is a write finished? | When the store has it; answer after that |
| One process or many? | One process and one event loop for this round; many is a follow-up |
| Search order and matching? | Popularity high to low, then title A to Z ignoring case, then id; partial and case-insensitive |

## 9. Follow-up questions with model answers

### Make concurrent adds atomic when there are several app instances

- The per-list `asyncio.Lock` holds inside one process and one event loop. Two instances behind a load balancer each have their own.
- Move atomicity into the store: a version number on the list and a conditional write (save only if the version is still the one you loaded; reload and retry on conflict), or an atomic append such as an add-to-set update.
- With items as rows, a unique key on (list id, title id) makes a duplicate add impossible whatever the code does.
- Keep the in-process lock as a cheap first line: it cuts conflicts, but it no longer carries correctness.
- Test it with two app instances on one store and adds spread across both.

### Make delete idempotent

- There are two meanings. A retried request (same key) must get the same answer. A new delete of a title that is gone gets 404 here, because the app shows "already removed" from it.
- Remember the first answer per member and key, below 500 only, and replay it.
- In production the key lives in the database with an expiry (24 hours is common), written in the same transaction as the change, so a crash between change and record cannot apply it twice.
- Two retries in flight at once: claim the key first with a pending marker; the second waits for the result or gets 409.
- A key reused for a different request gets 422; store a hash of method, path and body to detect it.

### A list with tens of thousands of titles

- Every add loads and rewrites the whole list today: the bytes written per add grow with the list, and the duplicate check is a full scan.
- Store items as rows keyed by list and title. Add and remove then touch one row, and the unique key replaces the duplicate scan.
- Page `GET /lists/{id}` with a cursor on the added order; never send 50,000 items in one answer.
- `GET /lists` scans every list in the store (`scan`) on every call. Keep an index of lists per member and a stored count.
- The per-list lock stops being a bottleneck once writes touch rows instead of the whole document.

### How would you find the two bugs no test points at?

- List the layers every request passes through and mark the ones no failing test blamed: router, route table, middleware, storage wrapper. Read each against the README.
- Look for rules stated in docstrings ("the first pattern that matches wins") and check every place that depends on them.
- Read each early `return await nxt()` in the middleware: each one is a path that skips a check.
- Send one request by hand to every documented route, including the newest one (FS-88) and the public ones without a token.
- Ask the assistant for a table of method, path, middleware run and handler reached; then check two rows yourself.

### What would you ask the assistant, and what would you read yourself?

- Ask: "map every path from `App.handle` to the store", "list every coroutine call in `marquee/` that is not awaited", "write a test that runs six adds with `asyncio.gather` on `MemoryStore(load_ticks=2, save_ticks=3)`".
- Ask it to explain a traceback, not to make it go away. The B1 fix is a `return`, not a change to `Response.send`.
- Read yourself: every diff, the route table, the rate limiter and the README contract table. They are short and they decide correctness.
- Refuse any fix that edits a given test or silences an error.
- Before running `checks/`, ask for a review of your diff against the README's answers table.

### How do you know you are done when the tests you can see are green?

- Green visible tests prove four symptoms are gone, not six bugs. The brief says six.
- Every fix has a test that failed before it, including the two bugs found by reading.
- Revert each fix once and watch a test fail. For the two hidden bugs, that is exactly what the grader does.
- Set the conditions the visible tests never set: a busy store, concurrent requests, callers without a token, a missing title, a non-numeric id.
- Read the README's contract and answers tables once more, line by line, against the behaviour.

### Rate limiting with several instances, or behind a proxy

- An in-memory window counts per instance: three instances allow three times the limit.
- Move the counter to a shared store (a counter with expiry, or a sorted set of times per caller) or to a gateway in front.
- `client` must be the real caller: behind a proxy, read it from a forwarded header set by your own proxy only, or every caller looks like one.
- Many members behind one address share a bucket: keep the anonymous limit generous and the member limit tight.
- Keep answering 429 with `retry_after`, so clients back off instead of retrying in a loop.

### Why should a second answer crash instead of being ignored?

- A second `send` means the handler kept running after it answered, so it may have changed data the client was told was refused (B1).
- Ignoring it (t3) hides the bug and keeps the change. Raise in tests; in production, log and alert.
- The fix is in the control flow: `return` after every error answer, or helpers like `_owned_list` that answer and return `None`.
- A lint rule catches the pattern: `res.error(...)` in a handler that is not followed by `return`.

## 10. What a strong candidate does by hand and what they delegate

| By hand | Delegate |
| --- | --- |
| Run both test commands and read each failure | Summarise the package and draw the request path |
| Read the router docstring against the route table, and `rate_limit` against the README | List every coroutine call without `await` in `marquee/` |
| Decide where each fix goes: a `return`, not a quieter `send`; one id helper, not one handler | Write the `asyncio.gather` concurrency tests on the slow store |
| Choose the concurrency design and say why (lock now, conditional writes with more instances) | Write the idempotency middleware once the rules are stated |
| Review every diff line by line | Write the `field=all` branch and its tests |
| Decide when it is done: six bugs, a test for each, `checks/` at the end | Draft the one-line explanation of each fix |

## 11. What you would say about production

- The per-list lock is correct for one process. With more instances, atomicity moves to the store: versioned conditional writes, or items as rows with a unique key.
- Idempotency keys belong in the database, written with the change in one transaction, with an expiry and a request hash.
- Never answer success for a write that has not landed. If the answer must be fast, write the change and an outbox event in one transaction.
- Alert on double answers and on 500s (`App.errors`). Count 429s per route: a route with none is a limit hole.
- Add a route-table test that sends every documented path and checks which route answered, so shadowing fails a test instead of waiting for a review.
- Rate limit at the edge as well as in the app, keyed on a client address you trust.
- The published flag is a visibility rule, not a search detail. Put it in one published-only query helper so no new field can bypass it.
- Roll out by replaying a day of the access log (`App.access_log`) against old and new code and diffing the answers; watch the 404 `not_in_list`, 429 and 503 rates after release.
