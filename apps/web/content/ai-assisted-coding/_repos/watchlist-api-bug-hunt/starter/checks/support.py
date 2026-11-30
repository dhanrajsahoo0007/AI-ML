"""Shared rig for the grader suite. It uses only the names the README lists under "Interface the grader relies on".

Every scenario runs on a fresh event loop in a worker thread with a time limit, so a lock that is never released
or a blocking call fails one check with a message instead of hanging the suite.
"""
import asyncio
import threading
from pathlib import Path

from marquee.app import Settings, create_app
from marquee.clock import FakeClock
from marquee.storage import MemoryStore

DATA = Path(__file__).resolve().parent.parent / "data"
TOKENS = {"maya": "tk-maya-58c1", "omar": "tk-omar-0b72", "lena": "tk-lena-9e40"}
CLIENT = "203.0.113.10"


def request(method, path, user=None, body=None, query=None, headers=None, client=CLIENT):
    all_headers = dict(headers or {})
    if user is not None:
        all_headers["authorization"] = f"Bearer {TOKENS[user]}"
    return {"method": method, "path": path, "headers": all_headers, "query": dict(query or {}),
            "body": body, "client": client}


def new_app(store=None, clock=None, rate_limit=1000, window=10.0):
    return create_app(DATA, store=store if store is not None else MemoryStore(), clock=clock or FakeClock(),
                      settings=Settings(rate_limit=rate_limit, rate_window_s=window))


async def make_list(app, user="maya", name="Sunday films"):
    response = await app.handle(request("POST", "/lists", user, {"name": name}))
    assert response["status"] == 201, f"could not create a list: {response}"
    return response["body"]["id"]


async def add(app, list_id, title_id, user="maya", key=None):
    headers = {"idempotency-key": key} if key else None
    return await app.handle(request("POST", f"/lists/{list_id}/items", user, {"title_id": title_id},
                                    headers=headers))


async def remove(app, list_id, title_id, user="maya", key=None):
    headers = {"idempotency-key": key} if key else None
    return await app.handle(request("DELETE", f"/lists/{list_id}/items/{title_id}", user, headers=headers))


async def watch(app, list_id, title_id, user="maya"):
    return await app.handle(request("PATCH", f"/lists/{list_id}/items/{title_id}", user, {"watched": True}))


async def items(app, list_id, user="maya"):
    response = await app.handle(request("GET", f"/lists/{list_id}", user))
    assert response["status"] == 200, f"could not read list {list_id}: {response}"
    return response["body"]["items"]


async def title_ids(app, list_id, user="maya"):
    return [item["title_id"] for item in await items(app, list_id, user)]


async def search(app, q, field=None, client=CLIENT):
    query = {"q": q} if field is None else {"q": q, "field": field}
    return await app.handle(request("GET", "/titles/search", query=query, client=client))


def ids_of(response):
    assert response["status"] == 200, f"search failed: {response}"
    return [hit["id"] for hit in response["body"]["results"]]


def code_of(response):
    body = response.get("body") or {}
    return (body.get("error") or {}).get("code")


def run(scenario, timeout=5.0):
    """Run the coroutine function `scenario` on its own event loop in a worker thread; return its result."""
    outcome = {}

    def target():
        try:
            outcome["value"] = asyncio.run(asyncio.wait_for(scenario(), timeout))
        except asyncio.TimeoutError:
            outcome["error"] = AssertionError(
                f"timed out after {timeout} s: a request waits for something that never happens, for example a "
                "lock that a failed request never released")
        except BaseException as exc:  # re-raised on the test thread below
            outcome["error"] = exc

    worker = threading.Thread(target=target, daemon=True)
    worker.start()
    worker.join(timeout + 1.0)
    if worker.is_alive():
        raise AssertionError(f"still running after {timeout + 1.0} s: something blocks the event loop "
                             "(time.sleep, a threading lock, or a busy loop)")
    if "error" in outcome:
        raise outcome["error"]
    return outcome.get("value")
