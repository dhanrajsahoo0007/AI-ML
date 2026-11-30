"""Helpers for the team's tests."""
from kettle.system import build_system


def system():
    """A fresh system over data/orders.json."""
    return build_system()


def trace(system) -> str:
    """The event log, for failure messages. Read it the way you would read production logs."""
    return "\nevent log:\n" + "\n".join(system.events.lines())
