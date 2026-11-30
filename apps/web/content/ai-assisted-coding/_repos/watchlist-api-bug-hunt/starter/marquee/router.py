"""Maps a method and a path to a route.

A pattern is a path whose segments are either literal text or `{name}`, which matches any one segment and hands
it to the handler as a string in `req.params`. Routes are tried in the order they were added, and the first
pattern that matches the path and the method wins.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable


@dataclass(frozen=True)
class Route:
    method: str
    pattern: str
    handler: Callable
    name: str
    public: bool = False  # True: no token needed
    schema: str | None = None  # name of the body schema the validate middleware checks


class Router:
    def __init__(self) -> None:
        self.routes: list[Route] = []

    def add(self, method: str, pattern: str, handler: Callable, *, name: str, public: bool = False,
            schema: str | None = None) -> None:
        self.routes.append(Route(method.upper(), pattern, handler, name, public, schema))

    def match(self, method: str, path: str):
        """Return (route, params). When nothing matches, return (None, methods the path does allow)."""
        segments = split(path)
        allowed = set()
        for route in self.routes:
            params = match_segments(split(route.pattern), segments)
            if params is None:
                continue
            if route.method == method:
                return route, params
            allowed.add(route.method)
        return None, sorted(allowed)


def split(path: str) -> list[str]:
    return [part for part in path.strip("/").split("/") if part]


def match_segments(pattern: list[str], segments: list[str]):
    if len(pattern) != len(segments):
        return None
    params = {}
    for want, got in zip(pattern, segments):
        if want.startswith("{") and want.endswith("}"):
            params[want[1:-1]] = got
        elif want != got:
            return None
    return params
