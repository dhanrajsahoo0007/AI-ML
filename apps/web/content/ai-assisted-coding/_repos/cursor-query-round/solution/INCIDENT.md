# INC-2291: statement exports list some transfers twice and miss others

## Cause

`statement_page` sorted the account's rows newest first and served `rows[offset:offset + 50]`; the page
token was that offset. Between two page requests a second or two apart, the payouts service inserted newer
transfers at the top, which pushed rows already listed onto the next page (listed twice). The expire-holds job
deleted pending holds that had already been listed, which pulled unlisted rows back above the boundary (never
listed). At night nothing writes, so offsets stay true and exports are clean.

`statements.py` did not change this quarter; the traffic did. It also never used `rowkit.pages`, so fixing
`paginate` in Part 2 did not fix the export.

## Timeline of one export

Page size 3 for brevity. The account starts with seven transfers, newest first: A B C D E F G.

| Step | What happens | What the export has so far |
| --- | --- | --- |
| 1 | Page 1, offset 0: A B C. Token: offset 3 | A B C |
| 2 | Payouts inserts N, newer than A. Order is now N A B C D E F G | A B C |
| 3 | Page 2, offset 3: C D E. Token: offset 6 | A B C C D E (**C twice**) |
| 4 | Expire-holds deletes B, a pending hold already listed. Order is now N A C D E F G | A B C C D E |
| 5 | Page 3, offset 6: G. No more pages | A B C C D E G (**F never listed**) |

## Fix

- `statement_page` is now `paginate` over `Query(table).where("account", "==", account)
  .order_by("created_at", descending=True)`. Ties go to `id`, also descending, so the order is total.
- A page token names the last row listed, by its sort key `(created_at, id)`. The next page is every row
  strictly after that key. Inserts above it and deletes anywhere cannot move it; a deleted last row still has
  a place in the order, so the next page starts in the right place.
- Version 1 tokens that clients hold during the deploy work for one page, at their offset, and the page they
  return carries a new token.
- Proof: `tests/test_statements.py` (`TestInc2291`) inserts at the top, deletes a listed hold, and deletes the
  last listed row between page requests; each export lists every original transfer once, in order.

## What the fix does not guarantee

- **New transfers during an export.** One newer than the last row listed is not in this export; one older
  (a late, back-dated settlement) is. Both are in the next export.
- **A transfer whose `created_at` changes during an export** moves across the page boundary, so it can be
  listed twice or not at all.
- **Values from different moments.** Page 1 and page 4 are read seconds apart: a hold listed as `pending` on
  page 1 may be `settled` by page 4. The export is not a statement as of one point in time.
- **What it would take:** a read as of one point in time for the whole export. Either keep a snapshot per
  export on the server (copies held until the export ends or a time limit passes: memory per running export),
  or version rows (each write creates a new version stamped with a sequence number; the token carries the
  export's sequence; a reader picks, for each row, the newest version at or below it; old versions are
  dropped once no open export can need them).

## Follow-ups

- **Monitoring:** duplicate ids per export (the exporter can count them as it writes); `InvalidTokenError`
  rate by token version, so we see when version 1 tokens stop arriving; rows per export against the account's
  row count at the start.
- **Clients:** the dashboard export should de-duplicate by `id` as a safety net, not as the fix.
- **Clean-up:** list exports taken in business hours since Monday, tell the three confirmed merchants and
  offer a fresh export.
