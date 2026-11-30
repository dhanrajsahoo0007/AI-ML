# Fernhill Screen: watch-list API bug hunt

## The brief

> Fernhill Screen is a members' film club with its own streaming app. This repo is the watch-list service behind
> the app: members keep lists of films to watch, tick them off as watched, and search the catalogue.
>
> Routing, middleware and storage are in place, and the service worked last sprint. Since the last merge, several
> tests fail. You have 60 minutes and the AI assistant. Find the bugs and fix them, then harden the add and remove
> paths.
>
> We grade with a hidden test suite. It covers six bugs. The tests you have point at four of them.

There is no web framework and no network. A request is a plain dict that `App.handle` passes through the router,
the middleware and a handler. Storage is an in-memory store with the database's contract, including its delays and
its failures.

## Parts

| Part | Minutes | What you do |
| --- | --- | --- |
| 1. Orient | 10 | Run the tests and read each failure. Trace one request from `App.handle` to the store and back. Say where each failing test points. |
| 2. Fix what the tests show | 20 | Fix the bugs behind the failing tests in `tests/test_api.py`. Make the smallest change that fixes each one, and rerun the tests after each fix. |
| 3. Find what they don't show | 15 | Two bugs have no failing test. Find them by reading the layers the failing tests did not touch. Fix each one and write a test for it that fails on the code as you received it. |
| 4. Harden | 12 | Make add idempotent and remove safe to repeat, keep concurrent writes to one list, and add `field=all` to search. `tests/test_hardening.py` has a first test for three of these; the concurrency test is yours to write. |

Part 4 in detail:

- Adding a title that is already on the list must not add it twice.
- The app retries a request when the answer is lost on a bad connection. Add and remove accept an optional
  `idempotency-key` header. A request that repeats a key gets the first answer again and changes nothing.
- Two requests that change the same list at the same moment must not undo each other.
- Search gets `field=all`: the query may match the title, any cast member or the director. Search shows published
  titles only, on every field.

## The API

Every route except the two under `/titles` needs a token: header `authorization: Bearer <token>`. Tokens are in
`data/users.json`. A list belongs to the member who created it, and only that member may read or change it.

| Method and path | Body | Success |
| --- | --- | --- |
| `POST /lists` | `{"name": "Sunday films"}` | 201, the new list |
| `GET /lists` | | 200, `{"lists": [{"id": "l1", "name": "Sunday films", "count": 2}]}`: your lists, oldest first |
| `GET /lists/{list_id}` | | 200, the list |
| `POST /lists/{list_id}/items` | `{"title_id": 3104}` | 201, `{"added": true, "list": ...}` |
| `PATCH /lists/{list_id}/items/{title_id}` | `{"watched": true}` | 200, the list |
| `DELETE /lists/{list_id}/items/{title_id}` | | 204, no body |
| `DELETE /lists/{list_id}/items/watched` | | 200, `{"removed": 2, "list": ...}`: removes every watched title |
| `GET /titles/search?q=tide&field=title` | | 200, `{"results": [...], "count": 2}`; `field` is `title` (the default) or `cast` |
| `GET /titles/{title_id}` | | 200, the title |

A list looks like `{"id": "l1", "name": "Sunday films", "owner": "maya", "items": [{"title_id": 3104,
"watched": false}]}`, items in the order they were added.

Errors have the body `{"error": {"code": "...", "message": "..."}}`. The codes:

| Status | Code | When |
| --- | --- | --- |
| 400 | `invalid_body` | The body does not match the route's schema (`marquee/schemas.py`) |
| 400 | `invalid_query` | Search without `q`, or an unknown `field` |
| 400 | `invalid_title_id` | A title id in the path that is not a number |
| 401 | `unauthorized` | No token on a route that needs one, or a token we do not know |
| 403 | `forbidden` | The list belongs to someone else |
| 404 | `list_not_found` | No such list |
| 404 | `unknown_title` | No such title in the catalogue, or it is not published |
| 404 | `not_in_list` | The title is not on the list |
| 404, 405 | `not_found`, `method_not_allowed` | No route for that path, or not for that method |
| 429 | `rate_limited` | Too many requests; the error also carries `retry_after` in seconds |
| 503 | `storage_unavailable` | The store failed; nothing was changed |

Rate limit: 20 requests per caller in any 10 seconds (`Settings` in `marquee/app.py`).

## Layout

| File | What it is |
| --- | --- |
| `marquee/app.py` | `create_app`, `Settings`, and `App.handle`: one request through router, middleware chain and handler |
| `marquee/http.py` | `Request` (built from the request dict) and `Response` (one answer per request) |
| `marquee/router.py` | `Router`: maps a method and a path to a route |
| `marquee/routes.py` | The route table |
| `marquee/middleware.py` | `authenticate`, `rate_limit` (with `RateLimiter`) and `validate`, in that order |
| `marquee/schemas.py` | Body schemas and the checker `validate` uses |
| `marquee/handlers.py` | The route handlers |
| `marquee/storage.py` | `MemoryStore`, its errors, and `ListRepo`, the only code that talks to the store |
| `marquee/catalogue.py` | The film catalogue and search |
| `marquee/clock.py` | `SystemClock` and `FakeClock` |
| `marquee/__main__.py` | `python3 -m marquee` replays `data/session.json` and prints each answer |
| `data/` | `catalogue.json`, `users.json`, `session.json` |
| `tests/` | The tests we hand you |
| `checks/` | The hidden suite. Run it only at the end |

## How to run

From this folder, Python 3.10 or newer, standard library only:

```
python3 -m unittest discover -s tests -t .
python3 -m marquee
```

Run the hidden suite only when you are done, the way the grader will:

```
python3 -m unittest discover -s checks -t .
```

## Interface the grader relies on

`checks/` drives the service only through these names and shapes. Keep each one's name and meaning:

- `marquee.app.create_app(data_dir, *, store=None, clock=None, settings=None)` returns an `App`. `data_dir` is a
  folder holding `catalogue.json` and `users.json` as shipped.
- `await app.handle(request)` returns the response. A request is a dict with `method`, `path`, `headers` (names in
  lower case), `query` (strings), `body` (a dict or `None`) and `client` (the caller's address). A response is
  `{"status": <int>, "body": <dict or None>}`. The checks run all of one test's requests on one event loop.
- `marquee.app.Settings(rate_limit=20, rate_window_s=10.0)`.
- `marquee.clock.FakeClock(start)`, with `now()` and `advance(seconds)`. The rate limiter reads time only from the
  clock passed to `create_app`.
- `marquee.storage.MemoryStore(load_ticks=1, save_ticks=1)` and its `fail_saves(count, transient=True)`.
- The routes, bodies, statuses and error codes above, and the answers at the end of this file.
- One check runs your `tests/` against copies of the service with each of the two Part 3 bugs put back. It puts
  them back by wrapping `App.handle`, so your tests for them must send requests through `await app.handle(...)`.
- `marquee/` imports only the standard library and `marquee`.

Everything else is yours to change: every underscore name, `Handlers`, `ListRepo`, `Router`, `RateLimiter`, the
middleware functions and the route table. Rewrite a layer if that is the cleanest fix.

## Rules of the round

- 60 minutes. Use the AI assistant as much as you like, and be ready to explain every line you keep.
- Talk through what you find before you change it. Say which layer each bug is in.
- Keep `tests/` passing as you go. Do not edit a given test to make it pass.

## Answers to the questions you should ask

In a live round you would ask the interviewer. Write your own questions down first, then read this table. The
hidden suite assumes these answers.

| Question | Answer |
| --- | --- |
| What does removing a title that is not on the list return? | 404 `not_in_list`. The app shows "already removed" from that code, so it must not turn into a 204. |
| Then what does "safe to repeat" mean for remove? | A retry that carries the same `idempotency-key` gets the first answer (204) and changes nothing. A new remove of a title that is not there is still 404. |
| A title id in the path that is not a number? | 400 `invalid_title_id`, on every route that takes one. |
| Adding a title that is already on the list? | 200 with `{"added": false, "list": ...}`. The list does not change. |
| Whose idempotency keys are they? | Each member's own. The same key from two members is two different requests. |
| Which answers are remembered for a key? | The first answer, status and body, unless its status is 500 or above. A retry after a 503 runs again. |
| What if a key is reused for a different request? | It never is in our tests. A real API would answer 422. |
| Who is rate limited? | Every request on every route. A member with a token is counted by member; a caller without one by `client`. |
| How does the window work? | At most 20 accepted requests in any 10 seconds. A request stops counting 10 seconds after it was made. A refused request does not count. |
| What if the store fails? | 503 `storage_unavailable` and nothing changes. `StoreBusy` is retried once inside the request; `StoreDown` is not retried. |
| When is a write finished? | When the store has it. Answer only after that. |
| One process or many? | One process, one event loop. Any design that keeps every write is fine. |
| Search order? | Popularity high to low, then title A to Z ignoring case, then id low to high. |
| Is search case-sensitive? Whole words? | Neither: `q` matches any part of the text, ignoring case. |
| What does `DELETE /lists/{list_id}/items/watched` answer on a list with nothing watched? | 200 with `"removed": 0`. |
