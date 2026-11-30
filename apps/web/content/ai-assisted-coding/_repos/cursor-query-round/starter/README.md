# Quaymark ledger: rowkit cursors and statement pages

## The brief

> You are joining the ledger platform team at Quaymark, a payments company for small online shops. `rowkit` is
> our small in-memory table library. The statements service keeps each merchant's recent transfers in a rowkit
> table and pages through them for the dashboard and for CSV exports.
>
> This round has four parts on this one repo: a bug, a feature, a pull request an AI agent wrote, and a
> production incident. You have 60 minutes, your own editor and your own AI assistant. Tell me what you check
> and why. I care more about that than about typing speed.

| Part | Minutes | What you do |
| --- | --- | --- |
| 1. Bug RK-41 | 12 | Find why a loop over a cursor skips rows. Fix it. |
| 2. Order, limit, stable pages | 12 | Build `order_by` and `limit`; make page tokens stable. |
| 3. Review PR #57 | 18 | Review the AI-written snapshot pull request; write `REVIEW.md`; fix the blockers. |
| 4. Incident INC-2291 | 12 | Explain duplicate and missing rows in exports; fix what the library can fix. |

Do the parts in order. Each part must keep the earlier parts working.

### Part 1: Bug RK-41 (12 minutes)

> **RK-41: looping over a cursor returns every other transfer**
>
> Reported by Ines Okafor (reconciliation). Our new nightly check walks every transfer with
> `for row in Query(table).where("account", "==", acct).cursor():` and its totals come out at about half. On one
> account it crashed with `TypeError: 'NoneType' object is not subscriptable` on the last row. The same query
> with `fetch_many(500)` gives the right rows. Started after the lookahead change (RK-38). Repro:
> `tests/test_rk41.py`.

Find the cause and fix it. Be ready to show the interviewer the exact sequence of calls that loses a row. They
will also ask what else in `cursor.py` disagrees with its own docstrings.

### Part 2: Order, limit and stable pages (12 minutes)

The statements team needs two things from `Query` and one from `rowkit.pages`:

- `Query.order_by(field, descending=False)` and `Query.limit(n)`. Both are stubs today.
- `paginate(query, page_size, token)` must return rows in the query's order.
- Many transfers share a `created_at` second, and many share an amount. The same query must give the same order
  every time, and paging must return every row once.
- Today's page tokens are offsets into the result. Replace them with tokens that name where the last page
  ended (keyset), so a page does not depend on how many rows come before it.

Clients hold tokens that today's code issued. Decide what happens to them.

### Part 3: Review PR #57 (18 minutes)

An AI agent wrote PR #57, "Snapshot isolation for cursors". The description is `PR_DESCRIPTION.md` and the diff
is `PR.patch`. **The PR is already applied in this folder.** The statements team wants to use it for exports.

Review it. Copy `REVIEW_TEMPLATE.md` to `REVIEW.md`: a verdict, then comments ranked by severity, each with
evidence (a test or an exact trace). Fix every blocker. Fix the rest if you have time.

### Part 4: Incident INC-2291 (12 minutes)

> **INC-2291 (Sev 2): statement exports list some transfers twice and miss others**
>
> Since Monday, merchants exporting statements from the dashboard report transfers listed twice, and others
> missing. Support confirmed it on three busy accounts. Exports run at night are clean. The export calls
> `rowkit.statements.statement_page` until `next_token` is `None`, 50 rows a page, a second or two apart.
> Nobody has changed `statements.py` this quarter.
>
> Ops note: the payouts service inserts new transfers all day, and the expire-holds job deletes pending holds
> older than 15 minutes.

Copy `INCIDENT_TEMPLATE.md` to `INCIDENT.md`. Explain the cause with a timeline that shows one duplicate and one
miss happening. Fix what the library can fix. Say what still cannot be guaranteed, and what it would take.

## How a cursor behaves

This is the contract in `rowkit/cursor.py`, written when cursors were added.

- A cursor reads its rows once, front to back. It never goes back.
- `peek()` returns the next row without consuming it, or `None` at the end. Calling it again returns the same row.
- `fetch_one()` consumes and returns the next row, or `None` at the end.
- `fetch_many(n)` consumes and returns up to `n` rows, or `[]` at the end.
- `for row in cursor` yields each remaining row once.
- After the last row, every read keeps returning nothing.
- `close()` releases the rows. After it, every read raises `CursorClosedError`. Closing twice is fine, and a
  `with` block closes the cursor.
- Every row a cursor returns is the caller's own copy. Changing it changes nothing in the table.

## Layout

| File | What it is |
| --- | --- |
| `rowkit/table.py` | `Table`: rows are dicts keyed by `id`, kept in `id` order |
| `rowkit/filters.py` | `Filter`: one `where` condition |
| `rowkit/query.py` | `Query`: `where`, `order_by`, `limit`, `cursor` |
| `rowkit/cursor.py` | `Cursor`: the forward-only reader |
| `rowkit/snapshot.py` | New in PR #57 |
| `rowkit/pages.py` | `Page`, `paginate` and the page token helpers |
| `rowkit/statements.py` | `statement_page`: one page of an account's statement, newest first |
| `rowkit/export.py` | The CSV statement export: calls `statement_page` until `next_token` is `None` |
| `rowkit/reconcile.py` | The nightly reconciliation job: totals by status, read with a `for` loop |
| `rowkit/schema.py` | The transfers columns and their types |
| `rowkit/loader.py` | Loads `data/transfers.json` into a `Table` |
| `rowkit/__main__.py` | Prints one statement page, or totals, from the shell |
| `rowkit/errors.py` | `QueryError`, `CursorClosedError`, `InvalidTokenError` |
| `data/transfers.json` | 72 transfers on three merchant accounts |
| `tests/` | The team's tests, including the ones PR #57 adds |
| `checks/` | The grader suite. Run it at the end |
| `PR.patch`, `PR_DESCRIPTION.md` | PR #57 |
| `REVIEW_TEMPLATE.md`, `INCIDENT_TEMPLATE.md` | Your templates for parts 3 and 4 |

## Running it

From this folder, with Python 3.10 or newer and the standard library only:

```
python3 -m unittest discover -s tests -t .
python3 -m rowkit data/transfers.json acct-fernhill --page-size 5
python3 -m rowkit data/transfers.json acct-fernhill --totals
```

The first command is the team's suite. On the code as given, the RK-41 repro and the Part 2 tests fail; the rest
pass, including the tests PR #57 added.

`checks/` is the grader suite. Run it once, at the end, the way a reviewer would:

```
python3 -m unittest discover -s checks -t .
```

## Rules of the round

- 60 minutes, your own editor, any AI assistant. You must be able to explain every line you submit.
- Write your own prompts. Pasting this README into the AI shows nothing about you.
- Standard library only. Money is `decimal.Decimal`, never `float`.
- One AI session edits the code at a time.

## Interface the grader relies on

`checks/` uses only these names and behaviours. Keep each one's name and meaning. Everything else is yours to
change: every other function, class and module, every underscore name, and the whole internal design of
cursors, snapshots and tokens.

- `rowkit.table.Table(columns)`: `columns` is a sequence of field names that includes `"id"`. Methods:
  `insert(row)`, `update(row_id, **changes)`, `delete(row_id)`, `get(row_id)` (a copy, or `None`), `len(table)`.
  The checks use the columns `id`, `account`, `amount` (a `Decimal`), `currency`, `created_at` (an `int`) and
  `status`.
- `rowkit.query.Query(table)` with `where(field, op, value)`, `order_by(field, descending=False)` and `limit(n)`,
  each returning a new `Query`, and `cursor(snapshot=False, resume=None)`, called with keywords.
- The cursor that `cursor()` returns: `peek()`, `fetch_one()`, `fetch_many(n)`, iteration, `close()`, the
  property `closed`, `with`, and `resume_token()`. Rows are dicts with the table's columns.
- `rowkit.pages.paginate(query, page_size, token=None)` returns a `Page` with `rows` and `next_token`.
- `rowkit.statements.statement_page(table, account, token=None, page_size=50)` returns a `Page`.
- `rowkit.errors`: `QueryError`, `CursorClosedError`, `InvalidTokenError`.
- Tokens issued by today's `paginate` and `statement_page` (version 1) are the URL-safe base64, without `=`
  padding, of the JSON object `{"offset": <int>, "v": 1}`. The checks build some by hand.
- One check runs your `tests/` twice: as they are, and with `Query.cursor` wrapped so that a snapshot cursor
  takes its snapshot at its first read instead of when `cursor()` returns. At least one test must pass the
  first time and fail the second.
- Writes in the checks run on a second thread, and each must finish within 2 seconds.
- `rowkit/` imports only the standard library and itself.

## Answers to the questions you should ask

In a live round you would ask the interviewer. Write your own questions down first, then read this table. The
grader assumes these answers.

| Question | Answer |
| --- | --- |
| What order do rows come in without `order_by`? | `id` ascending, the table's own order. |
| How are ties broken? | By `id`, in the same direction as the sort: `order_by("amount", descending=True)` puts equal amounts in descending `id` order. |
| Can a query sort on two fields? | No. One field; a second `order_by` replaces the first. An unknown field is a `QueryError`. |
| What does `limit(n)` allow? | `n` is an `int` of 0 or more; anything else is a `QueryError`. A cursor returns at most `n` rows in total, across every read method. |
| Does a query's `limit` apply across pages? | No. `paginate` sets the page size itself and replaces any limit on the query. |
| Is there an empty last page? | No. `next_token` is `None` exactly when no rows are left. |
| What happens to version 1 tokens clients already hold? | They keep working for one page: a version 1 token resumes at its offset in the query's order, and the `next_token` it returns is the new kind. A version 1 token whose offset is not an `int` of 0 or more is an `InvalidTokenError`. |
| What about a token that cannot be read? | `InvalidTokenError`. Never start again from the first page without saying so. |
| Can a token be used with a different query? | No. A token works only with a query that has the same filters and the same order as the one that issued it. Anything else is an `InvalidTokenError`. The token never decides what the query matches. |
| Must tokens be URL-safe? | Yes: letters, digits, `-` and `_` only. They travel in query strings. |
| What does `resume=token` on `cursor()` do? | The cursor starts right after the row the token names, in the query's order. `resume_token()` names the last row the cursor returned (a peeked row does not count). |
| A snapshot is "as of" when? | As of the moment `cursor(snapshot=True)` returns, not the first read. Rows inserted later are not returned; rows deleted later are still returned; rows updated later come back with their old values. |
| Can an open cursor make a writer wait? | No. Writers never wait for readers, however long a cursor stays open. |
| What may a live cursor (`snapshot=False`) see? | No promise about writes made while it is open. |
| What must hold when rows are written between page requests? | Every row that exists and is unchanged for the whole paging session appears exactly once, in order. Rows inserted, deleted or re-sorted during the session may or may not appear; say so in `INCIDENT.md`. |
| What order is a statement page in? | Newest first: `created_at` descending, ties by `id` descending. |
| How big do tables get? | Tens of thousands of rows per table; a statement export reads a few thousand. |
