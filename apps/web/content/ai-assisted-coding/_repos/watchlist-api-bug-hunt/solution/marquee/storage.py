"""Storage. MemoryStore stands in for the document database; ListRepo is the only code that talks to it."""
from __future__ import annotations

import asyncio
import json


class StorageError(Exception):
    """The store failed. Nothing from that call was written."""


class StoreBusy(StorageError):
    """The store shed load for a moment. Safe to retry at once."""


class StoreDown(StorageError):
    """The store is unavailable. Do not retry inside a request."""


class MemoryStore:
    """An in-memory document store with the database's contract.

    `load` and `save` each take `load_ticks` / `save_ticks` turns of the event loop, the way a network round trip
    would, so requests in flight interleave the way they do in production. Values cross the boundary as JSON in
    both directions: what you load is your own copy, and nothing reaches the store until you save it.
    """

    def __init__(self, load_ticks: int = 1, save_ticks: int = 1):
        self.load_ticks = load_ticks
        self.save_ticks = save_ticks
        self._docs: dict[str, str] = {}
        self._failures: list[type] = []

    def fail_saves(self, count: int, transient: bool = True) -> None:
        """Make the next `count` saves fail: StoreBusy when transient, StoreDown otherwise."""
        self._failures.extend([StoreBusy if transient else StoreDown] * count)

    async def load(self, key: str):
        await _turns(self.load_ticks)
        doc = self._docs.get(key)
        return None if doc is None else json.loads(doc)

    async def save(self, key: str, value) -> None:
        await _turns(self.save_ticks)
        if self._failures:
            raise self._failures.pop(0)(f"save {key} failed")
        self._docs[key] = json.dumps(value)

    async def scan(self, prefix: str) -> list:
        """Every document whose key starts with `prefix`. Reads the whole keyspace, like a table scan."""
        await _turns(self.load_ticks)
        return [json.loads(doc) for key, doc in sorted(self._docs.items()) if key.startswith(prefix)]


async def _turns(count: int) -> None:
    for _ in range(count):
        await asyncio.sleep(0)


class ListRepo:
    """Loads and saves watch lists. A list is a dict with id, name, owner and items."""

    def __init__(self, store: MemoryStore):
        self._store = store
        self._last_id = 0
        self._locks: dict[str, asyncio.Lock] = {}

    def lock(self, list_id: str) -> asyncio.Lock:
        """The lock for one list. A writer holds it from load to save, so two writers cannot interleave."""
        lock = self._locks.get(list_id)
        if lock is None:
            lock = self._locks[list_id] = asyncio.Lock()
        return lock

    def new_id(self) -> str:
        self._last_id += 1
        return f"l{self._last_id}"

    async def load(self, list_id: str):
        return await self._store.load(self._key(list_id))

    async def lists_of(self, owner: str) -> list:
        """Every list `owner` has, oldest first."""
        docs = await self._store.scan(self._key(""))
        return sorted((doc for doc in docs if doc["owner"] == owner), key=lambda doc: int(doc["id"][1:]))

    async def save(self, lst: dict) -> None:
        """Write the list back; return once the store has it. A busy store gets one immediate retry."""
        key = self._key(lst["id"])
        try:
            await self._store.save(key, lst)
        except StoreBusy:
            await self._store.save(key, lst)

    @staticmethod
    def _key(list_id: str) -> str:
        return f"list:{list_id}"
