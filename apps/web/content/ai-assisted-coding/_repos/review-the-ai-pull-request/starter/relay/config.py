"""Service configuration. Unknown keys are an error, so a typo cannot pass silently."""
from __future__ import annotations

from dataclasses import dataclass, fields


@dataclass
class Config:
    max_attempts: int = 3        # store write attempts, including the first
    retry_base_s: float = 0.05   # first backoff delay; doubles each retry

    # Processor selection. "batch" uses BatchProcessor; "sync" is the original
    # one-at-a-time processor, kept for rollback.
    mode: str = "batch"
    # Events per store call. 25 keeps us well inside the store's 50-event limit.
    batch_size: int = 25
    # Upper bound on how long an accepted event waits in the buffer at low traffic.
    flush_interval_ms: int = 50

    @classmethod
    def from_dict(cls, data: dict) -> "Config":
        known = {f.name for f in fields(cls)}
        unknown = sorted(set(data) - known)
        if unknown:
            raise ValueError(f"unknown config keys: {', '.join(unknown)}")
        return cls(**data)
