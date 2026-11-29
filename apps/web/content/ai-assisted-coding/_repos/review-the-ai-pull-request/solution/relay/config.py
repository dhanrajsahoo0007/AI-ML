"""Service configuration. Unknown keys are an error, so a typo cannot pass silently."""
from __future__ import annotations

from dataclasses import dataclass, fields


@dataclass
class Config:
    max_attempts: int = 3        # store write attempts, including the first
    retry_base_s: float = 0.05   # first backoff delay; doubles each retry

    # Processor selection. "batch" uses BatchProcessor; "sync" is the original
    # one-at-a-time processor, kept as the fallback and for rollback.
    mode: str = "batch"
    # Events per store call. The store takes at most 50. At 50 one instance sustains about
    # 11,100 events/s on the store's cost model (python3 -m relay.bench), against a
    # documented peak of 9,000. At 25 it is about 7,700, below peak.
    batch_size: int = 50
    # A partial batch is written once its oldest event has waited this long. With the
    # 10 ms tick this keeps accept-to-write under the README's 100 ms.
    flush_interval_ms: int = 50

    @classmethod
    def from_dict(cls, data: dict) -> "Config":
        known = {f.name for f in fields(cls)}
        unknown = sorted(set(data) - known)
        if unknown:
            raise ValueError(f"unknown config keys: {', '.join(unknown)}")
        return cls(**data)
