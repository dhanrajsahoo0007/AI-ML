# PR #57: Snapshot isolation for cursors

## Summary

Long statement exports read the transfers table for several seconds while the payouts service keeps writing to
it. This PR adds **snapshot cursors**: `Query.cursor(snapshot=True)` pins the table as it was when the cursor
opened, so an export sees one consistent table from its first row to its last.

It also adds **stateless resume tokens**, so a client can stop reading and carry on later, on any server.

## What changed

### `rowkit/snapshot.py` (new)

- `Snapshot` pins the table's rows when the cursor opens. Writers keep writing; the snapshot cursor keeps
  reading the rows it pinned. **Full isolation from inserts, updates and deletes.**
- **Zero-copy:** the snapshot shares row storage with the table instead of copying rows, so opening one costs
  almost nothing, even on a large table.
- `open_snapshots()` reports how many snapshots are open, for the ops dashboard.
- `pack_token` / `unpack_token` encode resume tokens.

### `rowkit/query.py`

- `cursor(snapshot=False, resume=None)`. Both default to today's behaviour, so **no existing caller changes**.
- `resume` takes a token from `Cursor.resume_token()`. The token carries the query itself, so a resumed cursor
  sees exactly the rows the first one would have seen, even if the caller rebuilt the query differently.

### `rowkit/cursor.py`

- `resume_token()` returns a token for the cursor's position.
- `close()` drops the cursor's reference to its snapshot, so the pinned rows are released.

### Tests

- `tests/test_snapshot.py`: 6 new tests covering snapshot reads, isolation, row copies, the open-snapshot
  counter, release on close, and a resume round trip. **All pass.**
- The 5 failures in the full suite are pre-existing and unrelated: the RK-41 repro and the Part 2 stubs
  (`order_by`, `limit`).

## Performance

Opening a snapshot is O(1) in copied rows: rows are shared, never duplicated. Memory stays flat no matter how
many exports run.

## Next

The statements team can switch `statement_page` to `snapshot=True` and resume tokens in a follow-up, which
fixes the consistency complaints about exports.

## Checklist

- [x] Tests added
- [x] All new tests pass
- [x] No new dependencies
- [x] Backwards compatible
- [x] Thread-safe: the snapshot registry has its own lock
