"""Wires the service together and runs one request through it."""
from __future__ import annotations

import json
import traceback
from dataclasses import dataclass
from pathlib import Path

from marquee.catalogue import Catalogue
from marquee.clock import SystemClock
from marquee.handlers import Handlers
from marquee.http import Request, Response, ResponseAlreadySent
from marquee.middleware import RateLimiter, authenticate, idempotency, rate_limit, validate
from marquee.routes import build_routes
from marquee.storage import ListRepo, MemoryStore, StorageError

DATA_DIR = Path(__file__).resolve().parent.parent / "data"


@dataclass(frozen=True)
class Settings:
    rate_limit: int = 20  # accepted requests per caller...
    rate_window_s: float = 10.0  # ...in any window this long


def create_app(data_dir=DATA_DIR, *, store=None, clock=None, settings=None) -> "App":
    data_dir = Path(data_dir)
    settings = settings or Settings()
    clock = clock or SystemClock()
    store = store if store is not None else MemoryStore()
    catalogue = Catalogue.from_file(data_dir / "catalogue.json")
    users = json.loads((data_dir / "users.json").read_text(encoding="utf-8"))
    handlers = Handlers(catalogue, ListRepo(store))
    limiter = RateLimiter(settings.rate_limit, settings.rate_window_s, clock)
    chain = [authenticate(users["tokens"]), rate_limit(limiter), validate(), idempotency()]
    return App(build_routes(handlers), chain)


class App:
    def __init__(self, router, middleware: list):
        self.router = router
        self.middleware = list(middleware)
        self.access_log: list[dict] = []  # one entry per request: method, path, route, user, status
        self.errors: list[str] = []  # tracebacks of requests that ended in a 500

    async def handle(self, request: dict) -> dict:
        req = Request.from_dict(request)
        res = Response()
        try:
            await self._dispatch(req, res)
        finally:
            self.access_log.append({
                "method": req.method, "path": req.path, "route": req.route.name if req.route else None,
                "user": req.user, "status": res.status,
            })
        return res.to_dict()

    async def _dispatch(self, req: Request, res: Response) -> None:
        route, params = self.router.match(req.method, req.path)
        if route is None:
            if params:
                res.error(405, "method_not_allowed", f"this path takes {', '.join(params)}")
            else:
                res.error(404, "not_found", "no such route")
            return
        req.route, req.params = route, params
        try:
            await self._run(0, req, res)
        except ResponseAlreadySent:
            raise  # a bug in a handler or middleware: never hide it
        except StorageError:
            if not res.sent:
                res.error(503, "storage_unavailable", "the store failed; nothing was changed")
        except Exception:
            self.errors.append(traceback.format_exc())
            if not res.sent:
                res.error(500, "internal_error", "something went wrong")
        if not res.sent:
            res.error(500, "no_response", f"{route.name} did not answer")

    async def _run(self, i: int, req: Request, res: Response) -> None:
        if i == len(self.middleware):
            return await req.route.handler(req, res)
        return await self.middleware[i](req, res, lambda: self._run(i + 1, req, res))
