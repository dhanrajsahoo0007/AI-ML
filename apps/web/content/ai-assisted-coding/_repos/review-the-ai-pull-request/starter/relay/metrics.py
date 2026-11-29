"""Counters. Dashboards read these names; do not rename one without telling the on-call team."""
from __future__ import annotations

import threading

# One line of help per counter the dashboards read. Unknown counters render without help.
HELP = {
    "accepted": "Events accepted by submit (HTTP 202).",
    "rejected": "Events refused by validation (HTTP 400).",
    "bad_request": "Request bodies that were not an event.",
    "written": "Events written to the store.",
    "dead_lettered": "Accepted events sent to the dead-letter sink.",
    "processor_fallback": "Times the service fell back to the sync processor.",
}


class Metrics:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._counts: dict[str, int] = {}

    def incr(self, name: str, n: int = 1) -> None:
        with self._lock:
            self._counts[name] = self._counts.get(name, 0) + n

    def get(self, name: str) -> int:
        with self._lock:
            return self._counts.get(name, 0)

    def snapshot(self) -> dict[str, int]:
        with self._lock:
            return dict(sorted(self._counts.items()))

    def render(self, prefix: str = "relay") -> str:
        """Plain-text export for the metrics endpoint: optional help line, then name and value."""
        lines = []
        for name, value in self.snapshot().items():
            if name in HELP:
                lines.append(f"# HELP {prefix}_{name} {HELP[name]}")
            lines.append(f"{prefix}_{name} {value}")
        return "\n".join(lines) + ("\n" if lines else "")
