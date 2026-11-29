"""Turn a condition string into a Condition tree the engine can evaluate."""
from __future__ import annotations

from .conditions import Condition


def parse(text: str) -> Condition:
    """Parse one condition, for example `country == "ZZ"`.

    Raises RuleSyntaxError for a condition that cannot be read. The error carries a column; the engine adds
    the line number.
    """
    raise NotImplementedError("parse is not written yet")
