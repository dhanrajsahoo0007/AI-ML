# Wrenfield Libraries: the book table

## The brief

> You have joined the platform team at Wrenfield Libraries, a network of four public branches and one staff-only
> store. Librarians look after the collection in an internal web app. Its main screen is the book table: one row
> per title, and above it a line of numbers (titles, copies, available, on loan, overdue). This repo is the
> backend for that screen. The front end belongs to another team and ships separately.
>
> Product has sent a request: `PRODUCT_REQUEST.md`. Nobody from product is free today, so the request is all you
> get. Treat its gaps as questions and decide them. Then build it, fix a bug a librarian reported, and leave tests
> behind that would have caught that bug. You have 60 minutes, your own editor and your own AI.

The list endpoint, the summary line and the branch picker are live and in daily use. The search is not built.

## Parts

| Part | Minutes | What you do |
| --- | --- | --- |
| 1. Pin down the request | 8 | Read `PRODUCT_REQUEST.md` and the code. Fill in `DECISIONS.md`. |
| 2. Search and two dropdowns | 20 | Build the request into `GET /books`. |
| 3. Bug LIB-212 | 15 | Find why the numbers above the table are wrong. Fix it. |
| 4. Tests that would have caught it | 12 | Unit tests for your filter logic; endpoint regression tests for LIB-212. |

### Part 1: Pin down the request (8 minutes)

The request leaves a lot open. Write each decision in `DECISIONS.md`, one line each, and mark it *asked* (you
would confirm it with the product manager) or *assumed* (you chose, and you will say so). Nothing grades this
file. Parts 2 to 4 grade whether your decisions hold up. Stop at 8 minutes.

### Part 2: Search and two dropdowns (20 minutes)

Build the request into the existing list endpoint, `GET /books`, as three new query params:

- `q`: the text in the search box
- `genre`: the first dropdown
- `format`: the second dropdown

Filter on the server, before pagination, so `total` and every page reflect the filter. Keep the order of rows
stable. Bad input gets a clear error response, not a crash. `tests/test_search.py` holds the tests the team wrote
for this; they fail until you build it.

### Part 3: Bug LIB-212 (15 minutes)

> **LIB-212: the numbers above the book table are wrong when a filter is on**
>
> Reported by Priya Raman (Circulation) on staging, after the search went in.
>
> If I pick Elm Street in the branch picker, the table shows Elm Street's books, but the numbers above it stay
> the same as for the whole network. Same with the new search: I typed "harbour", got 3 rows, and the line above
> still said 57 titles. Also the overdue number looks low to me most days. Not sure if that is related.
>
> **Comment from Tom Achebe (front end):** we render `body.summary` exactly as the API sends it, and we cache
> nothing. Could it be last month's overdue change (LIB-158)? Or something in `metrics.py`?

Find the cause and fix it. The front end must keep working without a change, so keep the response shape. Be
ready to say what you checked first, and why.

### Part 4: Tests that would have caught it (12 minutes)

Add to `tests/`:

- unit tests for your filter logic: matching, case, accents, several words, blank input, the dropdowns;
- endpoint-level regression tests for LIB-212 that go through `create_app(...).handle(...)`, on a fixture where
  the filtered and unfiltered summaries must differ.

The grader puts the LIB-212 bug back into a copy of your app and runs your `tests/` against it. At least one of
your tests must fail there, both when the summary ignores every filter and when it ignores only the new ones.

## Layout

| File | What it is |
| --- | --- |
| `wrenlib/app.py` | `create_app` and `Library`, which routes a request dict to a handler |
| `wrenlib/api.py` | The handlers, one function per route |
| `wrenlib/service.py` | Builds the table rows (visibility, branch, counts, order, pages) and the loan lists |
| `wrenlib/metrics.py` | The numbers above the table, and the managers' reports |
| `wrenlib/search.py` | Where LIB-204 goes. Not built yet |
| `wrenlib/web.py` | Query param parsing, `ParamError`, and the response helpers, including the error body |
| `wrenlib/store.py` | Loads and checks the data files into a `Catalog` |
| `wrenlib/models.py` | `Branch`, `Book`, `Copy`, `Loan`, `BookRow` |
| `wrenlib/textutil.py` | Text folding for comparing and sorting |
| `wrenlib/config.py` | Page sizes, genre and format codes, the data folder |
| `wrenlib/__main__.py` | Send one request from the shell |
| `data/` | A 60-title sample of the catalogue; production holds about 40,000 titles |
| `PRODUCT_REQUEST.md` | The request from product (LIB-204) |
| `DECISIONS.md` | Your Part 1 template |
| `tests/` | The team's tests. Add yours here |
| `checks/` | The grader suite. Run it at the end |

## Running it

From this folder, with Python 3.10 or newer and the standard library only:

```
python3 -m unittest discover -s tests -t .
python3 -m unittest tests.test_search
python3 -m wrenlib "GET /books?branch=elm&page_size=5"
```

The sample in `data/` was exported on 18 March 2026. The command-line tool uses that date as today unless you
pass `--today 2026-03-20`.

`checks/` is the grader suite. Run it once, at the end, the way a reviewer would:

```
python3 -m unittest discover -s checks -t .
```

## Rules of the round

- 60 minutes, your own editor, any AI assistant.
- Write your own prompts. Do not paste `PRODUCT_REQUEST.md`, the ticket or this README into the AI; work from
  your `DECISIONS.md`.
- While you work, run one test module at a time. Run the full suites at the end.
- One AI session edits the code at a time. Two agents in the same files is how builds break.
- Commit after each part (`git init` first if you want history).
- Standard library only. You must be able to explain every line you submit.

## Interface the grader relies on

`checks/` drives the app only through these names and shapes. Keep each one's name and meaning. Everything else
is yours to change: every other module, function and class, and every underscore name.

- `wrenlib.app.create_app(data_dir, today)` returns a `wrenlib.app.Library`. `data_dir` is a folder holding the
  four data files below. `today` is a `datetime.date`, and it is the only clock the app reads.
- `Library.handle(request)` returns a response. A request is a dict
  `{"method": "GET", "path": "/books", "query": {"page": "2"}}`; query values are strings, as a browser sends
  them. A response is `{"status": <int>, "body": <dict>}`.
- Routes: `GET /books`, `GET /books/<id>`, `GET /branches`, `GET /reports/branches`.
- `GET /books` query params: `page`, `page_size`, `branch`, and the new `q`, `genre`, `format`.
- `GET /books` body has exactly the keys `items`, `page`, `page_size`, `total`, `summary`. Each item has exactly
  `id`, `title`, `author`, `genre`, `format`, `year`, `copies`, `available`. `summary` has exactly `titles`,
  `copies`, `available`, `on_loan`, `overdue`, all integers.
- A bad query param: status 400, body `{"error": {"code": "invalid_param", "param": <name>, "message": <text>}}`.
  An unknown book: status 404, error code `not_found`.
- Data files, each a JSON list: `branches.json` (`id`, `name`, `public`), `books.json` (`id`, `title`, `author`,
  `genre`, `format`, `year`), `copies.json` (`id`, `book_id`, `branch_id`), `loans.json` (`id`, `copy_id`,
  `patron`, `out`, `due`, `returned`; ISO dates, `returned` is `null` while the copy is out).
- One check runs your `tests/` against copies of the app with the LIB-212 bug put back. It does this by replacing
  `Library.handle`, so your endpoint-level tests must call `create_app(...).handle(...)`.
- `wrenlib/` imports only the standard library and itself.

## Answers to the questions you should ask

In a live round you would put these to the product manager. Write your own questions in `DECISIONS.md` first,
then read this table. The grader assumes these answers.

| Question | Answer |
| --- | --- |
| Which fields does the search cover? | Title and author. Not genre, format, year or branch. ISBN search is a later ticket. |
| Does case matter? Accents? | Neither, on either side: `calderon`, `CALDERÓN` and `Calderón` all find Inés Calderón. |
| What about several words? | Split the text on spaces. Every word must appear in the title or the author, in any order and in either field. A word may be part of a longer word: `harb` finds "Harbour". |
| What does a blank search or a blank dropdown mean? | No filter. The "All" option sends an empty value or leaves the param out. Spaces around the text do not count. |
| How long can the search text be? | 100 characters after trimming spaces. Longer is a 400 naming `q`. |
| What do the dropdowns send? | Codes, not labels. Genre: one of `config.GENRES` (`mystery`, not "crime"; `children`, not "kids"). Format: one of `config.FORMATS` (`book`, `large_print`, `audiobook`, `dvd`). The labels are not decided; the front end owns them. |
| How do the filters combine? | AND. A title must match the search, the genre, the format and the branch picker, whichever are set. |
| What about an unknown genre or format? | 400, with the error body the endpoint already uses for a bad `page`, naming the param. |
| What do `total` and the pages mean with a filter on? | `total` counts the matching titles across all pages. Pages cut the filtered list. A page past the end is empty, as today. The front end goes back to page 1 when a filter changes; the API keeps no state. |
| What order do results come in? | The same as today: title ignoring case and accents, then id. No relevance ranking. |
| Which titles can appear at all? | Only titles with a copy at a public branch, as today. The search must not reveal anything held only in the Reserve Vault. |
| What should the summary numbers cover? | Exactly the titles that match every filter, across all pages, counting copies the way the rows do (with a branch picked, that branch's copies only). None of the five stays network-wide. |
| Is a copy due today overdue? | No. Overdue means the due date is before today (LIB-158). |
| May the response change shape? | No. Same keys, same types. The front end ships on its own schedule. |
