"""Helpers for the tests: build a request dict, and run a scenario on its own event loop with a time limit."""
import asyncio
import threading
from pathlib import Path

from marquee.app import Settings, create_app
from marquee.clock import FakeClock
from marquee.storage import MemoryStore

DATA = Path(__file__).resolve().parent.parent / "data"
TOKENS = {"maya": "tk-maya-58c1", "omar": "tk-omar-0b72", "lena": "tk-lena-9e40"}


def request(method, path, user=None, body=None, query=None, headers=None, client="203.0.113.10"):
    """A request as App.handle takes it. `user` adds that member's token."""
    all_headers = dict(headers or {})
    if user is not None:
        all_headers["authorization"] = f"Bearer {TOKENS[user]}"
    return {"method": method, "path": path, "headers": all_headers, "query": dict(query or {}),
            "body": body, "client": client}


def new_app(store=None, clock=None, rate_limit=1000):
    """An app on the shipped data, a fresh store and a fake clock. The rate limit is high unless a test sets it."""
    return create_app(DATA, store=store if store is not None else MemoryStore(), clock=clock or FakeClock(),
                      settings=Settings(rate_limit=rate_limit, rate_window_s=10.0))


async def make_list(app, user="maya", name="Sunday films"):
    response = await app.handle(request("POST", "/lists", user, {"name": name}))
    assert response["status"] == 201, response
    return response["body"]["id"]


async def add(app, list_id, title_id, user="maya", headers=None):
    return await app.handle(request("POST", f"/lists/{list_id}/items", user, {"title_id": title_id},
                                    headers=headers))


async def title_ids(app, list_id, user="maya"):
    response = await app.handle(request("GET", f"/lists/{list_id}", user))
    assert response["status"] == 200, response
    return [item["title_id"] for item in response["body"]["items"]]


def run(scenario, timeout=5.0):
    """Run the coroutine function `scenario` on a fresh event loop in a worker thread and return its result.

    A scenario that waits forever fails with a message instead of hanging the suite.
    """
    outcome = {}

    def target():
        try:
            outcome["value"] = asyncio.run(asyncio.wait_for(scenario(), timeout))
        except asyncio.TimeoutError:
            outcome["error"] = AssertionError(
                f"timed out after {timeout} s: a request is waiting for something that never happens")
        except BaseException as exc:  # handed to the test thread below
            outcome["error"] = exc

    worker = threading.Thread(target=target, daemon=True)
    worker.start()
    worker.join(timeout + 1.0)
    if worker.is_alive():
        raise AssertionError(f"still running after {timeout + 1.0} s: something blocks the event loop")
    if "error" in outcome:
        raise outcome["error"]
    return outcome.get("value")
