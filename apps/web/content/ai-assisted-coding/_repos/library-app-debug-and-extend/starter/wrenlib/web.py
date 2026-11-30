"""Query param parsing and response helpers shared by the handlers.

Every handler answers {"status": int, "body": dict}. Errors share one body shape so the front end can
show them the same way on every screen:

    {"error": {"code": "invalid_param", "param": "page", "message": "page must be at least 1"}}
"""
from __future__ import annotations


class ParamError(ValueError):
    """A query param the handler cannot use. `param` names it in the error body."""

    def __init__(self, param: str, message: str):
        super().__init__(message)
        self.param = param


def int_param(query: dict, name: str, default: int, minimum: int | None = None,
              maximum: int | None = None) -> int:
    """A whole-number param. Missing or blank means `default`."""
    raw = query.get(name)
    if raw is None or str(raw).strip() == "":
        return default
    try:
        value = int(str(raw).strip())
    except ValueError:
        raise ParamError(name, f"{name} must be a whole number, not {raw!r}") from None
    if minimum is not None and value < minimum:
        raise ParamError(name, f"{name} must be at least {minimum}")
    if maximum is not None and value > maximum:
        raise ParamError(name, f"{name} must be at most {maximum}")
    return value


def branch_param(query: dict, catalog):
    """The branch chosen in the branch picker, or None for the whole network.

    A blank value means "All branches", the picker's first option. A staff-only branch is reported as
    unknown, so the error does not reveal that it exists.
    """
    raw = str(query.get("branch") or "").strip()
    if not raw:
        return None
    branch = catalog.branch(raw)
    if branch is None or not branch.public:
        raise ParamError("branch", f"unknown branch {raw!r}")
    return branch


def ok(body: dict) -> dict:
    return {"status": 200, "body": body}


def bad_param(exc: ParamError) -> dict:
    return {"status": 400, "body": {"error": {"code": "invalid_param", "param": exc.param, "message": str(exc)}}}


def not_found(message: str) -> dict:
    return {"status": 404, "body": {"error": {"code": "not_found", "message": message}}}
