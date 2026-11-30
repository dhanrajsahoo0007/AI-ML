# Review: PR #57, snapshot isolation for cursors

## Verdict

**Request changes.** Snapshot cursors are the right idea and the opt-in flag is the right shape. As written,
though, the snapshot is not isolated from updates, a resume token lets a merchant read another account, and
resume repeats the offset bug behind INC-2291. The PR's tests could not have caught any of the three.

## Claims I checked

- **"Full isolation from inserts, updates and deletes."** False for updates. I opened a snapshot over
  `acct-a`, updated `tr-004` on another thread, then read: the new amount came back. A row updated out of the
  filter vanished. Inserts and deletes only look isolated because the list holds references to old dicts.
- **"Zero-copy, O(1), memory stays flat."** It copies a reference to every row of the table, not only the
  matches, and keeps every snapshot in `_OPEN_SNAPSHOTS` for ever. 100 closed snapshot cursors over a
  2,000-row table still held about 1.6 MB.
- **"A resumed cursor sees exactly the rows the first one would have seen."** It sees the token's filters,
  not the caller's, and it skips `pos` rows of a new snapshot, so writes in between skip or repeat rows.
- **"All new tests pass."** True, and it proves little: no test writes between open and read, and two tests
  assert nothing.
- **"No new dependencies, backwards compatible."** True: `snapshot=False` keeps the old path.

## Comments, most serious first

### 1. The snapshot holds the table's own row dicts, so updates show through

- **Where:** `rowkit/snapshot.py:30` (`self.rows = list(table.scan())`) and `:38` (copy at read time)
- **Severity:** blocker
- **What breaks:** `Table.update` changes row dicts in place. The snapshot copies the list, not the rows, and
  copies each row only when it is read, so every update made after open is visible. The headline claim is
  false.
- **Evidence:** `checks.test_part3.TestSnapshotIsolation` (update before the first read, update after it, row
  updated out of the filter). Trace: `cur = q.cursor(snapshot=True)`; `table.update("tr-004",
  amount=Decimal("0.01"))`; `cur.fetch_many(100)` returns `tr-004` at `0.01`.
- **Suggested fix:** copy the matching rows at open, under the table lock. `Table.select(predicate)` already
  does exactly that. The other correct design is row versions (update replaces the dict); either way, the
  copy must happen before `cursor()` returns, not in a generator.

### 2. A resume token replaces the caller's filters

- **Where:** `rowkit/query.py:63`
- **Severity:** blocker
- **What breaks:** `cursor(resume=token)` rebuilds the query from the token's `where` list. Tokens are
  unsigned base64 JSON, so a merchant who edits the account in their token reads another merchant's
  transfers.
- **Evidence:** `checks.test_part3.TestResumeTokens.test_token_from_another_query_is_refused`: a token from
  `acct-a`'s cursor, passed to `acct-b`'s query, returns `acct-a` rows.
- **Suggested fix:** the caller's query always decides what matches. The token carries only a position and
  a fingerprint of the query (filters and order); a mismatch is `InvalidTokenError`.

### 3. Resume is an offset into a new snapshot

- **Where:** `rowkit/query.py:64`, `rowkit/cursor.py:88`
- **Severity:** blocker
- **What breaks:** the token stores how many rows were read, and resume skips that many rows of a fresh
  snapshot. Delete a row before that point and an unread row is skipped; insert one and a read row repeats.
  This is INC-2291 again, in the code the statements team plans to use for exports.
- **Evidence:** `checks.test_part3.TestResumeTokens.test_resume_after_a_delete_skips_nothing` (`tr-008` is
  never returned) and `test_resume_after_an_insert_repeats_nothing` (`tr-006` twice).
- **Suggested fix:** keyset. The token names the last row returned by its sort key, `(field, id)`, and the
  resumed cursor starts strictly after it.

### 4. Every snapshot copies the whole table and is never released

- **Where:** `rowkit/snapshot.py:32`
- **Severity:** should-fix (a reviewer could argue blocker: this leaks in a long-running service)
- **What breaks:** every snapshot pins a reference to every row in the table and is appended to a global
  list that nothing removes from. `close()` drops only the cursor's reference.
- **Evidence:** `checks.test_part3.TestSnapshotMemory`: 1,589 KiB retained after 100 closed cursors.
- **Suggested fix:** copy only the matching rows, keep them on the cursor alone, drop them on close. If the
  dashboard needs an open-snapshot count, decrement it in `close()`.

### 5. The tests never write between open and read

- **Where:** `tests/test_snapshot.py:18`, `:32`, `:34`
- **Severity:** should-fix
- **What breaks:** nothing in production, but "all tests pass" hides comments 1 to 4.
  `test_snapshot_is_isolated` reads an unchanged table; `after >= before` always holds;
  `test_close_releases_the_snapshot` asserts nothing.
- **Evidence:** `checks.test_part3_tests`: taking every snapshot at its first read changes no test result.
- **Suggested fix:** for each claim, a test that writes between open and the first read, and one that
  writes after it. Assert values, not counts.

### 6. `pack_token` re-implements `pages.encode_token`, and its tokens break in URLs

- **Where:** `rowkit/snapshot.py:50`
- **Severity:** should-fix
- **What breaks:** standard base64 with `=` padding (and `+` or `/` for some inputs) in a token that travels
  in a query string: 22 of 31 resume tokens on `acct-fernhill` contain `=`. `default=str` also turns `Decimal` filter
  values into text, so an amount filter matches nothing after a resume (13 rows, then 0).
- **Evidence:** `checks.test_part3.TestResumeTokens.test_resume_tokens_are_url_safe`.
- **Suggested fix:** one token codec (`rowkit/tokens.py`), used by pages, statements and cursors.

### 7. `import copy` is unused

- **Where:** `rowkit/snapshot.py:16`
- **Severity:** nit
- **Suggested fix:** remove it, or use it for comment 1.

## What I changed

- `rowkit/snapshot.py`: `take()` returns copies of the matching rows, made under the table lock at open. No
  registry.
- `rowkit/tokens.py` (new): one codec; version 2 keyset tokens with a query fingerprint; version 1 offsets
  accepted for one page.
- `rowkit/query.py`, `rowkit/cursor.py`: resume by key; the caller's query decides what matches.
- `tests/test_snapshot.py`: isolation tests that write between open and read; token tests.

## What is good and should stay

- `snapshot` is opt-in and the old path is the default, so the change can ship behind a flag.
- Copying each row as it is handed out is right: callers get their own dict. Keep it, and snapshot at open
  as well.
- A resume token on the cursor is useful. It now shares the page token format, so one decoder handles both.
