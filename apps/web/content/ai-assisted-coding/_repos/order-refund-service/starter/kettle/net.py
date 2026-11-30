"""A fake HTTP network. Both services run in this process, and every call between them goes through here, so a
test can inject latency, lost responses, crashes and errors at the boundary, the way they happen in production.

Faults (`FakeNetwork.inject`):
  timeout_before  the request never arrives; the caller waits out its timeout, then gets Timeout
  timeout_after   the server handles the request and commits; the response is lost; the caller gets Timeout
  crash_before    the calling process dies before the request leaves
  crash_after     the server handles the request; the calling process dies before it reads the answer
  unavailable     the server answers 503 without handling the request
  error_after     the server handles the request, then answers 500

Bodies cross the network as JSON, so nothing is shared between the services and a Decimal must travel as a
string.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from urllib.parse import parse_qsl, urlsplit

FAULTS = ("timeout_before", "timeout_after", "crash_before", "crash_after", "unavailable", "error_after")


class Timeout(Exception):
    """The caller stopped waiting. The server may or may not have handled the request."""


class ProcessCrash(BaseException):
    """Stands for the calling process dying. A BaseException on purpose: never catch it."""


@dataclass
class Request:
    method: str
    path: str
    query: dict
    body: dict
    headers: dict


@dataclass
class Response:
    status: int
    body: dict = field(default_factory=dict)
    headers: dict = field(default_factory=dict)


@dataclass
class _Fault:
    host: str
    kind: str
    method: str | None
    path: str | None
    times: int

    def matches(self, host: str, method: str, path: str) -> bool:
        return (self.times > 0 and self.host == host and self.method in (None, method)
                and (self.path is None or path.startswith(self.path)))


class FakeNetwork:
    def __init__(self, clock, events) -> None:
        self.clock, self.events = clock, events
        self._hosts: dict = {}
        self._latency: dict[str, float] = {}
        self._faults: list[_Fault] = []

    def register(self, host: str, handler) -> None:
        self._hosts[host] = handler

    def set_latency(self, host: str, seconds: float) -> None:
        """Every call to `host` takes this long. Longer than the caller's timeout means the caller times out
        after the server has handled the call."""
        self._latency[host] = seconds

    def inject(self, host: str, fault: str, method: str | None = None, path: str | None = None,
               times: int = 1) -> None:
        """Make the next `times` matching calls to `host` fail. `path` matches by prefix, without the query.
        Faults are used in the order they were injected."""
        if fault not in FAULTS:
            raise ValueError(f"unknown fault {fault!r}; choose from {', '.join(FAULTS)}")
        self._faults.append(_Fault(host, fault, method, path, times))

    def clear_faults(self) -> None:
        self._faults.clear()

    def request(self, host: str, method: str, url: str, body: dict | None = None,
                headers: dict | None = None, timeout: float = 2.0) -> Response:
        parts = urlsplit(url)
        req = Request(method, parts.path, dict(parse_qsl(parts.query)), json.loads(json.dumps(body or {})),
                      dict(headers or {}))
        fault = self._take(host, method, parts.path)
        self.events.append("net", "request", host=host, call=f"{method} {url}", fault=fault or "-")
        if fault == "crash_before":
            raise ProcessCrash(f"caller died before {method} {url} left")
        if fault == "timeout_before":
            self._time_out(host, method, url, timeout)
        if fault == "unavailable":
            return Response(503, {"error": "unavailable"})
        resp = self._hosts[host](req)
        latency = self._latency.get(host, 0.0)
        if fault == "timeout_after" or latency > timeout:
            self._time_out(host, method, url, timeout)
        if fault == "crash_after":
            raise ProcessCrash(f"caller died waiting for {method} {url}")
        if fault == "error_after":
            resp = Response(500, {"error": "internal"})
        self.clock.advance(latency)
        return Response(resp.status, json.loads(json.dumps(resp.body)), dict(resp.headers))

    def _take(self, host: str, method: str, path: str) -> str | None:
        for fault in self._faults:
            if fault.matches(host, method, path):
                fault.times -= 1
                return fault.kind
        return None

    def _time_out(self, host: str, method: str, url: str, timeout: float) -> None:
        self.clock.advance(timeout)
        self.events.append("net", "timeout", host=host, call=f"{method} {url}", after_s=timeout)
        raise Timeout(f"{method} {url}: no answer after {timeout} s")
