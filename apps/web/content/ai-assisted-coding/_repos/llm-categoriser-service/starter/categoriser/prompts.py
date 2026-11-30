"""The prompt the categoriser sends for one ticket.

Support-ops tuned the wording below on 400 hand-labelled tickets. Change the wording only with a new labelled run.
Moving a piece of text to another part of the prompt does not change its wording.
"""
from __future__ import annotations

from dataclasses import dataclass

from .models import Ticket

# What each category means, in the words support-ops uses with agents.
CATEGORY_NOTES = {
    "billing": "charges, refunds, bills, payment methods",
    "outage": "no service at all",
    "slow_speed": "the service works but is slow or keeps dropping",
    "equipment": "router, cables, the kit in the box, hardware deliveries",
    "moving_home": "moving house or changing the service address",
    "cancellation": "wants to end the contract",
    "account_access": "log-in, password, account details",
    "other": "none of the above",
}


@dataclass(frozen=True)
class Prompt:
    system: str
    user: str


SYSTEM_TEMPLATE = """You sort customer messages for Fernbrook Fibre, a home broadband provider.
Choose the one category that fits the message best:
{category_lines}

The customer wrote this message on {channel}:
{message}

Answer with one JSON object and nothing else, in this shape:
{{"ticket_id": "<the ticket id>", "category": "<one category from the list>"}}"""


def build_prompt(ticket: Ticket, categories: tuple[str, ...]) -> Prompt:
    category_lines = "\n".join(f"- {name}: {CATEGORY_NOTES.get(name, name)}" for name in categories)
    system = SYSTEM_TEMPLATE.format(category_lines=category_lines, channel=ticket.channel, message=ticket.message)
    return Prompt(system=system, user=f"Ticket {ticket.ticket_id}")
