"""Errors rowkit raises. Callers catch these, never a bare Exception."""


class RowkitError(Exception):
    """Base class for every rowkit error."""


class QueryError(RowkitError):
    """A query, a row or an argument is not valid: unknown field, bad operator, bad limit."""


class CursorClosedError(RowkitError):
    """A read on a cursor after close()."""


class InvalidTokenError(RowkitError):
    """A page or resume token that cannot be used: unreadable, tampered, or issued for another query."""
