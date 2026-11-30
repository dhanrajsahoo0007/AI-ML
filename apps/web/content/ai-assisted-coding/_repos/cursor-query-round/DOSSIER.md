# Dossier: cursor-query-round

Everything in this repo is original: the library, the company, the names, the data, the bugs, the pull
request and every number. Only the theme and the shape of the round come from candidate reports.

## 1. What the real round is reported to be

| Fact | Source | Reliability |
| --- | --- | --- |
| A Coinbase onsite round with AI expected, four parts in order: find a bug, a feature, review a pull request, debug a production issue | `research/scenarios-first-pass.md` #29 (candidate write-up, April 2026) | One detailed report |
| The codebase is a small in-memory table whose query returns a forward-only cursor | `research/fintech-real-work.md`, "New detail" (Coinbase four-part round) | One report plus a question page |
| The bug: a `has_next()` that advances the index, called by `next()`, so the standard loop skips rows | Same, and `research/service-debugging.md` C1 | One report plus a question page |
| Part 2: the question page says add `limit`, `order_by` or keyset pagination; the write-up says the candidate talked through how they would build a feature | `service-debugging.md` C1; `scenarios-first-pass.md` #29 | The two sources differ |
| The pull request: AI-written, copies all matching rows but keeps references to the original dicts, so it gives no real isolation | `fintech-real-work.md` "New detail"; C1 | One report plus a question page |
| The incident: duplicates or skipped rows under concurrent writes | Same | One report plus a question page |
| Graders want a concrete trace of the bug, and keyset (not offset) pagination | `fintech-real-work.md` "New detail" | Question page |
| Follow-ups: the iterator protocol, MVCC, tamper-proof resume tokens | C1 | Question page |
| A related Coinbase question (Backend Senior+, onsite, June 2026): bidirectional cursor pagination breaks when many transactions share a timestamp; fix with a (timestamp, id) order; then add sorting by amount without breaking old clients (opaque, versioned cursors) | `fintech-real-work.md` #23; `service-debugging.md` C2 | One report (summary) |

Everything about the real round rests on **one detailed report plus question pages**. We do not know the real
code, names, data, pull request, timings or rubric. The page must say "modelled on a round reported at
Coinbase", never "Coinbase asks this".

## 2. What is ours and why

| Ours | Why |
| --- | --- |
| `rowkit`, Quaymark's in-memory table library, and a statements service on top | A merchant statement is where duplicate and missing rows hurt, and it gives the incident a real caller |
| Part 1's bug is a lookahead slot: `peek()` pulls a row into it and `fetch_one()` ignores it | The reported shape is a check method that advances; ours fails the same way (a loop calls the peek, then the consumer) without copying that code |
| A second, smaller bug: `close()` leaves the cursor readable | Seed; rewards reading the docstring contract, which the team's own close test does not cover |
| Part 2 is built, not talked through, and graded | The question page lists limit, order_by and keyset; building it gives `checks/` something to grade. A talk-through is still the first two minutes of the part |
| Old tokens keep working for one page | Item #23 / C2 say "without breaking old clients". The brief leaves it open; the README's answers table decides |
| The pull request also adds resume tokens and a snapshot registry | The reported PR flaw is the shallow snapshot. We add five more findings so the review needs ranking, as the other review scenario does |
| Part 4's incident lives in `statements.py`, which pages on its own | The comfortable reading is "Part 2 fixed pagination". The export never used `rowkit.pages`, which only reading shows |
| Writes in checks run on a second thread with a 2 second timeout | Pilot rule: no check may hang; a design that blocks writers fails with a message |

## 3. The design in ten lines

1. `Table(columns)`: row dicts keyed by `id`, kept in `id` order; `update` changes a dict in place.
2. `Query(table).where(...).order_by(...).limit(...)`: builders return new queries.
3. `query.cursor(snapshot=False, resume=None)` returns a forward-only `Cursor`.
4. `Cursor`: `peek`, `fetch_one`, `fetch_many`, iteration, `close`, `resume_token`.
5. `pages.paginate(query, page_size, token)` returns `Page(rows, next_token)`.
6. `statements.statement_page(table, account, token)`: one page, newest first; `export.py` loops over it.
7. Starter tokens (version 1) are URL-safe base64 of `{"offset": n, "v": 1}`.
8. Solution tokens (version 2) carry a query fingerprint and the last row's sort key `(field, id)`.
9. A snapshot copies the matching rows under the table lock when `cursor()` returns.
10. `reconcile.py` (the RK-41 reporter's job) reads with a `for` loop; `--totals` on the CLI shows the bug.

## 4. The parts

| Part | Minutes | Intent | What it tests in the candidate |
| --- | --- | --- | --- |
| 1. RK-41 | 12 | A bug that needs reading two methods, plus one nearby | Traces `__next__` to `peek()` to `fetch_one()`; writes the call sequence; checks the rest of the file against its docstring |
| 2. Order, limit, stable pages | 12 | Total order and keyset tokens | Asks about ties and old tokens before coding; tie-break by `id`; a token that names a row, not a count |
| 3. Review PR #57 | 18 | Review an AI pull request whose tests all pass | Tests the description's claims instead of reading them; writes between open and read; ranks; fixes three blockers |
| 4. INC-2291 | 12 | Explain duplicates and misses during writes | Finds the second paging path; a timeline with one duplicate and one miss; says what keyset cannot promise |

Budget across 60 minutes: 6 to read the README and run the tests, then 12 + 12 + 18 + 12. The parts in
`scenario.json` add to 54.

## 5. Planted bugs

| Id | File:line | Bug | How a candidate finds it |
| --- | --- | --- | --- |
| B1 | `rowkit/cursor.py:58` | `fetch_one()` pulls a fresh row and clears the lookahead slot, discarding the row `peek()` put there. `__next__` is `peek()` then `fetch_one()`: a loop returns rows 2, 4, 6 and, on an odd count, a final `None` | `tests/test_rk41.py` fails at once, but only shows the symptom. The cause needs reading `__next__`, `peek` and `fetch_one` together. The report's clue: `fetch_many(500)` works, because it never peeks. On paper: `peek` pulls r1, `fetch_one` pulls r2 and drops r1 |
| B2 | `rowkit/cursor.py:93` | `close()` sets the flag and empties the source, but only `fetch_many()` checks the flag. After close, `fetch_one()` returns `None`, a loop ends quietly, and `peek()` returns a buffered row | The README's cursor contract and the module docstring say reads after close raise. The team's close test passes because it only tries `fetch_many`. A cursor closed early truncates a result with no error: silent missing rows, the theme of the round |

## 6. The pull request and its findings

PR #57 changes 4 files, 145 lines added and 5 removed (`review/pr.patch`, made with `diff -ruN` against the
base): `rowkit/snapshot.py` (new), `rowkit/query.py`, `rowkit/cursor.py`, `tests/test_snapshot.py` (new). The
base's 28 tests behave the same with the PR; its 6 new tests pass.

| Id | Sev | Where | What | How a reviewer finds it |
| --- | --- | --- | --- | --- |
| F1 | blocker | `snapshot.py:30` | `list(table.scan())` keeps the live dicts; rows are copied only when read, so updates show through and a row updated out of the filter vanishes | Ask: "what does `Table.update` do to a dict the snapshot holds?" Then one test: open, update on another thread, read |
| F2 | blocker | `query.py:63` | Resume rebuilds the query from the token's `where`: an edited token reads another account | Read `cursor(resume=...)`: the caller's filters are never used. Use account A's token with account B's query |
| F3 | blocker | `query.py:64` | Resume skips `pos` rows of a new snapshot: an offset, the INC-2291 bug again | Search for what the token stores. Delete a read row between the two cursors |
| F4 | should-fix | `snapshot.py:32` | Every snapshot pins every table row and stays in a global list for ever | Read `__init__`; nothing removes from `_OPEN_SNAPSHOTS`. `tracemalloc` over 100 open-and-close cycles |
| F5 | should-fix | `tests/test_snapshot.py:18` | No test writes between open and read; two assert nothing | Read the tests before trusting "all pass". Break the snapshot on purpose and rerun |
| F6 | should-fix | `snapshot.py:50` | `pack_token` duplicates `pages.encode_token` with padded standard base64; `Decimal` filters become text | Grep for `b64encode`; compare with `pages.py`. Print a token |
| N1 | nit | `snapshot.py:16` | `import copy` is unused | Reading; a linter |

Severity reasoning:

- Blockers either break the PR's own headline claim (F1), expose another merchant's data (F2), or recreate
  the incident in the code meant for exports (F3).
- F4 is a slow leak in an opt-in feature; a reviewer who calls it a blocker has a case, since the statements
  team wants to turn it on for every export.
- F5 does not break production; it hides F1 to F4. F6 breaks clients that do not URL-encode tokens, and loses
  amount filters after a resume.

What an AI reviewer tends to catch, and miss:

- Likely caught: N1, F6 (once pointed at `pages.py`), F4 (a list that only grows is a known pattern).
- Likely missed: F1, because the docstring says "pins" and the code copies each row on read, which looks
  careful. F2, because the description sells it as a feature. F3, because "pos" reads like a cursor
  position, and it is correct on a table nobody writes to. F5, because test names cover every claim.
- Asked to fix them, assistants tend to land on the traps below: copy the list (t2), copy lazily (t3), or
  rename the offset (t4).

## 7. Traps

Each trap is the reference solution with one plausible mistake (`traps/<id>/`). "Team tests" means the
starter's `tests/` run against the trap; the solution's own `tests/` catch all six.

| Trap | The wrong fix | Caught by `checks/` | Team tests? | Source |
| --- | --- | --- | --- | --- |
| t1-next-only-fix | `__next__` calls `fetch_one()` directly; `fetch_one()` still ignores the peeked row | `test_part1.TestPeek` (3) | No | Reported bug shape (C1); the one-place fix is ours |
| t2-list-copy | `copy.copy` of the list of live rows | `test_part3.TestSnapshotIsolation` (3 update tests) | No | Reported PR flaw ("New detail") |
| t3-snapshot-at-first-read | Rows copied inside a generator, so the copy runs at the first read | `test_part3.TestSnapshotIsolation` (4), the late-snapshot mutation check | No | Ours; Tambon et al. (Part C #13) |
| t4-offset-renamed | A "version 2" token that stores the row's position | `test_part3.TestResumeTokens` (2), `test_part4` (5) | No | Keyset not offset ("New detail"); renaming is ours |
| t5-no-tie-break | Order and token keyed on the sort field alone | `test_part2` (7), `test_part4` (6) | Yes (3 tests) | Many rows share a timestamp (#23, C2) |
| t6-anchor-lookup | Resume finds the last row by id; if it was deleted, start again | `test_part4.test_last_row_of_a_page_deleted_before_the_next_request` | No | Ours, from the incident's expire-holds note; Tambon et al. |

Why each is plausible:

- t1 is the first fix an assistant offers when shown only the failing loop: the loop is where it breaks.
  `peek()` then `fetch_one()` still loses a row, and so does `paginate` in any design that peeks and then reads.
- t2 is the reported pull request's flaw again, one level down: a new list of the same dicts.
- t3 is a refactor for speed ("open is cheap"); a generator body does not run until `next()`. It even passes
  the update-after-first-read test.
- t4 passes every check on a table nobody writes to, which is every check in Part 2.
- t5 sorts correctly in ascending order by luck (Python's sort is stable and the table scans in `id` order),
  so it looks right until a page boundary falls inside a tie or the order is descending.
- t6 is keyset in name: it uses the id, not the key, to find its place, so it handles inserts and most
  deletes and fails only when the last listed row itself goes.

## 8. Grader design notes

- **Contract, not shape.** `checks/` uses only the README's "Interface the grader relies on": `Table`,
  `Query` builders, `cursor(snapshot=, resume=)`, the cursor methods, `paginate`, `statement_page`, the three
  errors and the version 1 token format. No underscore name, no patched internal.
- **Proof 1, renamed internals.** In a temp copy of the solution we renamed `Cursor._ahead`,
  `Cursor._last_key` and `Query._order`; all 54 checks still passed.
- **Proof 2, both isolation designs.** In a temp copy we changed the solution to version rows:
  `Table.update` replaces the row dict instead of changing it, and `snapshot.take` keeps references to the
  current versions, read under the lock. All 54 checks and all tests passed. The first draft of the
  mutation check made every snapshot cursor live; under version rows a live cursor is isolated too, so that
  draft failed a correct design. The shipped mutant takes the snapshot at the first read instead, which both
  designs' tests catch.
- **Mutation check (F5).** Runs `tests/` twice in-process, as given and with `Query.cursor` wrapped so a
  snapshot opens at its first read. It needs a test that passes the first time and fails the second, so the
  starter's failing RK-41 and Part 2 tests do not count. The wrapper opens the real cursor at once too, so a
  bad token still fails at `cursor()`. The suite runs on a thread with a 20 second timeout.
- **No hangs.** Every write in parts 3 and 4 runs on a `threading.Thread` joined with a 2 second timeout; a
  design that makes writers wait for an open cursor fails with "writers must never wait for readers".
- **Memory (F4).** `tracemalloc` measures memory still held after 100 open-read-close cycles over a
  2,000-row table with 10 matching rows: about 1,589 KiB on the PR, near 0 on either correct design. The
  budget is 256 KiB, so noise cannot flip it.
- **Part 4 covers the fixable behaviour only:** every original, unchanged row exactly once and in order.
  Inserted rows may appear or not; nothing checks the values of rows updated between pages.
- No `subTest`: loop iterations carry a `msg` instead, so the checker counts each test once.

## 9. Clarifying questions and the answers the README assumes

| Question | Assumed answer |
| --- | --- |
| How are ties broken, and in which direction? | By `id`, in the sort's direction |
| What happens to tokens clients already hold? | Version 1 tokens work for one page, at their offset; the page returns a new token |
| What if a token cannot be read, or comes from another query? | `InvalidTokenError`; never a silent restart from page 1 |
| A snapshot is as of when? | When `cursor(snapshot=True)` returns, not the first read |
| May a reader block writers? | No |
| What must hold when rows are written between pages? | Unchanged rows exactly once, in order; say what else can happen |
| Does `limit` apply across pages? | No; `paginate` sets the page size |
| Statement order? | `created_at` descending, ties by `id` descending |

## 10. Follow-up questions with model answers

### Why must a peek not advance? What does Python's iterator protocol expect?

- `__next__` returns the next item or raises `StopIteration`, and once it has raised it keeps raising.
  `__iter__` returns the iterator itself.
- A peek is a question, not a read: any number of peeks followed by one read must return the same row.
- On a forward-only source a peek has to read ahead, so the row goes into a lookahead slot and every
  consuming method takes from the slot first. That is the whole RK-41 fix.
- A `has_next()` style method is fine only if it is idempotent; the reported bug and ours both broke that.

### Offset or keyset pagination?

- Offset says "skip n rows". Any insert or delete before row n between two requests shifts the page: rows
  repeat or vanish. It also costs O(n) to skip on deep pages.
- Keyset says "rows after this key". Writes before the key cannot move it; with an index it is O(log n).
- Keyset needs a total order: the sort field plus a unique tie-break (`id`), and the token must carry both.
- Keyset cannot jump to page 7. If product needs page numbers, offer them on a snapshot, not on live data.

### MVCC in one minute

- Each write creates a new version of a row, stamped with a commit sequence number; old versions stay.
- A reader picks a sequence when it starts and, for each row, sees the newest version at or below it.
  Readers never block writers and writers never block readers.
- A cleanup job (vacuum) drops versions no open reader can see. Long-running readers hold old versions alive,
  which is the memory cost.
- Our copy-at-open snapshot is the simplest point-in-time read; version rows are how databases do it without
  copying the result.

### How do you make resume tokens tamper-proof?

- Never let a token decide what a query matches: filters come from the caller's request and its permissions.
- Bind the token to the query: a fingerprint of filters and order, checked on resume.
- Sign it with an HMAC over the payload (key held by the service, rotated with a key id in the token) so an
  edited token fails; encrypt it only if the sort values themselves are sensitive.
- Version it, expire it, and reject anything you did not issue with a clear error.

### How do you review a pull request whose tests all pass?

- Read the claims in the description and test each one; "all tests pass" is a claim about the tests.
- Read the tests first: what do they assert, and would they fail if the feature were broken? Break it on
  purpose (comment out the copy) and rerun.
- Write the missing test for each claim: here, one write between open and read.
- Rank by impact, give evidence per comment, and fix or send back the blockers.

### How would you add "sort by amount" without breaking old clients?

- Opaque, versioned tokens: old clients keep sending tokens they were given; the server knows each version.
- Old tokens resume in their old order for one page, or fail with a clear error if that is unsafe.
- The new order gets new tokens bound to it; a token used with a different order is rejected.
- Roll out readers of the new version before writers of it, so a mixed fleet never sees a token it cannot read.

### What would you monitor after the fix?

- Duplicate ids per export, counted by the exporter: should be 0.
- `InvalidTokenError` by token version: version 1 should fall to 0 within a day of deploy.
- Rows exported against the account's row count at the start; page latency at p99.
- Snapshot cursors open and bytes they hold, if snapshots are used for exports.

### What changes if the table is a real database?

- Keyset becomes `WHERE (created_at, id) < (:c, :i) ORDER BY created_at DESC, id DESC LIMIT 51`, with a
  composite index on `(account, created_at, id)`.
- Snapshots come from the database's own MVCC: one repeatable-read transaction per export, if exports are
  short enough to hold it open.

## 11. By hand and delegated

| Do by hand | Delegate to the AI |
| --- | --- |
| Trace `__next__`, `peek`, `fetch_one` on paper with three rows | Writing the regression tests once the trace is clear |
| Decide tie-break direction and the old-token policy; ask first | The token codec and its tests |
| Read the PR description and list every claim | "List every path that reads a row in a snapshot cursor, and where the copy happens" |
| The isolation test: open, write on another thread, read | Running the suite under the late-snapshot mutant |
| Find `statements.py`'s own offset paging | Drafting the INCIDENT.md timeline from your trace |

## 12. What you would say about production

- The incident was never about `rowkit` alone: any API that pages live data by offset has it. Audit other
  endpoints for `offset` tokens.
- Ship the keyset change with version 1 tokens accepted for one page, watch the version 1 rate fall, then
  remove the offset path.
- Snapshot cursors are a memory cost per open cursor; cap how many run at once and for how long.
- A point-in-time statement needs version rows or a held snapshot; say so to product instead of promising it.
- Tell the affected merchants and re-run their exports; the fix stops new duplicates, it does not repair
  files already downloaded.
