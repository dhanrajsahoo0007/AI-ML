"""Request and response objects.

A request arrives as a plain dict and becomes a Request. Middleware and handlers answer through a Response,
the way an Express or Django handler writes to its response object. A request gets exactly one answer.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


class ResponseAlreadySent(RuntimeError):
    """Something tried to answer a request that already has an answer."""


@dataclass
class Request:
    method: str
    path: str
    headers: dict
    query: dict
    body: Any
    client: str | None
    params: dict = field(default_factory=dict)  # filled in by the router, values are strings
    user: str | None = None  # set by the authenticate middleware
    route: Any = None  # the matched Route

    @classmethod
    def from_dict(cls, raw: dict) -> "Request":
        headers = {str(name).lower(): value for name, value in (raw.get("headers") or {}).items()}
        return cls(
            method=str(raw.get("method", "GET")).upper(),
            path=str(raw.get("path", "/")),
            headers=headers,
            query=dict(raw.get("query") or {}),
            body=raw.get("body"),
            client=raw.get("client"),
        )


class Response:
    """Collects the one answer to a request."""

    def __init__(self) -> None:
        self.status: int | None = None
        self.body: Any = None

    @property
    def sent(self) -> bool:
        return self.status is not None

    def send(self, status: int, body: Any = None) -> None:
        if self.sent:
            raise ResponseAlreadySent(f"response already sent ({self.status}); tried to send {status}")
        self.status = status
        self.body = body

    def error(self, status: int, code: str, message: str, **extra: Any) -> None:
        self.send(status, {"error": {"code": code, "message": message, **extra}})

    def to_dict(self) -> dict:
        return {"status": self.status, "body": self.body}
