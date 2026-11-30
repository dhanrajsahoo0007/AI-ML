"""Middleware. Each one is `async def middleware(req, res, nxt)`: it either answers through `res` and returns, or
awaits `nxt()` to pass the request on. App.handle runs them in this order: authenticate, rate_limit, validate,
idempotency, then the route's handler.
"""
from __future__ import annotations

import copy
from collections import deque

from marquee.schemas import check_body


def authenticate(tokens: dict):
    async def middleware(req, res, nxt):
        header = req.headers.get("authorization", "")
        if header:
            scheme, _, token = header.partition(" ")
            user = tokens.get(token) if scheme.lower() == "bearer" else None
            if user is None:
                return res.error(401, "unauthorized", "unknown or malformed token")
            req.user = user
        elif not req.route.public:
            return res.error(401, "unauthorized", "this route needs a token")
        return await nxt()

    return middleware


class RateLimiter:
    """Sliding window: at most `limit` accepted requests per caller in any `window_s` seconds."""

    def __init__(self, limit: int, window_s: float, clock):
        self.limit = limit
        self.window_s = window_s
        self._clock = clock
        self._accepted: dict[str, deque] = {}

    def check(self, caller: str) -> float:
        """Count one request from `caller`. Return 0 if it may go ahead, else the seconds until it may."""
        now = self._clock.now()
        times = self._accepted.setdefault(caller, deque())
        while times and times[0] <= now - self.window_s:
            times.popleft()
        if len(times) >= self.limit:
            return times[0] + self.window_s - now
        times.append(now)
        return 0


def rate_limit(limiter: RateLimiter):
    async def middleware(req, res, nxt):
        # Members are counted by member. A caller without a token is counted by address: the public routes
        # are the ones scrapers hit, so they are the last place to skip the limit.
        caller = f"user:{req.user}" if req.user is not None else f"client:{req.client}"
        wait = limiter.check(caller)
        if wait:
            return res.error(429, "rate_limited", "too many requests", retry_after=round(wait, 3))
        return await nxt()

    return middleware


IDEMPOTENT_ROUTES = {"add_item", "remove_item"}


def idempotency():
    """Replay the first answer to a repeated `idempotency-key`, per member, on add and remove.

    Answers of 500 or more are not remembered, so a retry after a store failure runs again. Keys live as long as
    the process; a real service would keep them in the store with an expiry.
    """
    answers: dict = {}

    async def middleware(req, res, nxt):
        key = req.headers.get("idempotency-key")
        if not key or req.route.name not in IDEMPOTENT_ROUTES:
            return await nxt()
        slot = (req.user, key)
        if slot in answers:
            status, body = answers[slot]
            return res.send(status, copy.deepcopy(body))
        await nxt()
        if res.sent and res.status < 500:
            answers.setdefault(slot, (res.status, copy.deepcopy(res.body)))

    return middleware


def validate():
    async def middleware(req, res, nxt):
        if req.route.schema is not None:
            problems = check_body(req.route.schema, req.body)
            if problems:
                return res.error(400, "invalid_body", "; ".join(problems), problems=problems)
        return await nxt()

    return middleware
