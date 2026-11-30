"""Runs one categorise job: one model call per ticket, at most max_in_flight at once, results in input order."""
from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass

from .config import Config
from .llm import LLMError, LLMTimeout, ProviderUnavailable, RateLimited
from .models import Result, Ticket
from .prompts import Prompt, build_prompt
from .usage import Meter
from .validate import check_reply, looks_like_injection

log = logging.getLogger("categoriser")

# Worth another try: the same request may well work in a moment. InvalidRequest is not: it fails the same way again.
RETRYABLE = (LLMTimeout, RateLimited, ProviderUnavailable)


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
    if not tickets:
        return Report(results=[], meter=meter)

    def categorise(ticket: Ticket) -> Result:
        return _categorise(ticket, llm=llm, clock=clock, config=config, meter=meter)

    # One worker per slot: the pool size is the in-flight limit, and a worker holds its slot through its retries.
    workers = max(1, min(config.max_in_flight, len(tickets)))
    with ThreadPoolExecutor(max_workers=workers, thread_name_prefix="categorise") as pool:
        futures = [pool.submit(categorise, ticket) for ticket in tickets]
        try:
            # Collect by position, not by completion, so the output keeps the input order.
            results = [future.result() for future in futures]
        except BaseException:
            for future in futures:
                future.cancel()  # start no new calls for a job that has already failed
            raise
    return Report(results=results, meter=meter)


def _categorise(ticket: Ticket, *, llm, clock, config: Config, meter: Meter) -> Result:
    try:
        return _categorise_one(ticket, llm=llm, clock=clock, config=config, meter=meter)
    except Exception as exc:  # one bad ticket must never stop the nightly run
        log.warning("ticket %s failed: %s", ticket.ticket_id, type(exc).__name__)
        return Result(ticket, "failed", None, "internal_error")


def _categorise_one(ticket: Ticket, *, llm, clock, config: Config, meter: Meter) -> Result:
    if looks_like_injection(ticket.message):
        log.warning("ticket %s held for a person: possible prompt injection", ticket.ticket_id)
        return Result(ticket, "rejected", None, "possible_injection")
    prompt = build_prompt(ticket, config.categories)
    completion, error = _call_with_retries(prompt, llm=llm, clock=clock, config=config, meter=meter)
    if error is not None:
        log.warning("ticket %s failed: %s", ticket.ticket_id, error.kind)
        return Result(ticket, "failed", None, error.kind)
    category, reason = check_reply(completion.text, ticket.ticket_id, config.categories)
    if reason is not None:
        log.warning("ticket %s rejected: %s", ticket.ticket_id, reason)
        return Result(ticket, "rejected", None, reason)
    return Result(ticket, "ok", category)


def _call_with_retries(prompt: Prompt, *, llm, clock, config: Config, meter: Meter):
    """Return (completion, None), or (None, the last LLMError) once the attempts run out or the error is final.

    Anything that is not an LLMError is a bug, not a bad ticket, so it is not caught here.
    """
    attempts = max(1, config.max_attempts)
    for attempt in range(1, attempts + 1):
        try:
            completion = llm.complete(system=prompt.system, user=prompt.user, timeout_s=config.timeout_s,
                                      max_tokens=config.max_tokens)
        except LLMError as error:
            meter.record(None)
            if not isinstance(error, RETRYABLE) or attempt == attempts:
                return None, error
            clock.sleep(_backoff(error, attempt, config))
        else:
            meter.record(completion)
            return completion, None
    raise AssertionError("unreachable")


def _backoff(error: LLMError, attempt: int, config: Config) -> float:
    """retry_base_s, doubling with each retry, and never sooner than a rate limit's Retry-After."""
    delay = config.retry_base_s * 2 ** (attempt - 1)
    retry_after = getattr(error, "retry_after_s", None)
    return max(delay, retry_after) if retry_after else delay
