"""Runs one categorise job: a prompt and a model call per ticket, and a Result per ticket in input order."""
from __future__ import annotations

import json
from dataclasses import dataclass

from .config import Config
from .models import Result, Ticket
from .prompts import build_prompt
from .usage import Meter


@dataclass
class Report:
    results: list[Result]
    meter: Meter

    def summary(self) -> dict:
        def count(status: str) -> int:
            return sum(1 for result in self.results if result.status == status)

        return {
            "rows": len(self.results),
            "ok": count("ok"),
            "failed": count("failed"),
            "rejected": count("rejected"),
            "llm_calls": self.meter.calls,
            "input_tokens": self.meter.input_tokens,
            "output_tokens": self.meter.output_tokens,
            "cost_usd": format(self.meter.cost(), "f"),
        }


def run_job(tickets: list[Ticket], *, llm, clock, config: Config) -> Report:
    meter = Meter(config.price_in_per_mtok, config.price_out_per_mtok)
    results = []
    for ticket in tickets:
        prompt = build_prompt(ticket, config.categories)
        completion = llm.complete(system=prompt.system, user=prompt.user, max_tokens=config.max_tokens)
        meter.record(completion)
        category = json.loads(completion.text)["category"]
        results.append(Result(ticket=ticket, status="ok", category=category))
    return Report(results=results, meter=meter)
