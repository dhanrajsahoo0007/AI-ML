"""What to do with a ticket: refund, close or escalate.

`Facts` is everything the rules may look at. `decide` turns facts into a `Decision`. Support leads read these
rules when a customer disputes an outcome, so every decision names the rule that made it.
"""
from __future__ import annotations

from dataclasses import dataclass, field

REFUND, CLOSE, ESCALATE = "refund", "close", "escalate"


@dataclass(frozen=True)
class Facts:
    order_id: str
    delivered: bool                  # the courier marked the order delivered
    minutes_late: int                # whole minutes after the promised time; 0 if on time or not delivered
    never_arrived: bool              # the customer says the order never came
    dropoff_photo: bool              # the courier took a photo at the door
    missing: dict = field(default_factory=dict)   # sku -> quantity the customer says is missing
    wrong: dict = field(default_factory=dict)     # sku -> quantity the customer says is wrong
    refunds_30d: int = 0             # the customer's refunds in the last 30 days
    account_flagged: bool = False    # Trust and Safety hold on the account


@dataclass(frozen=True)
class RefundPlan:
    """What to refund, before any money is worked out.

    kind "full": everything paid. kind "food": `percent` of the food. kind "items": the (sku, quantity,
    percent) entries in `items`.
    """
    kind: str
    percent: int = 100
    items: tuple = ()


@dataclass(frozen=True)
class Decision:
    action: str                      # REFUND, CLOSE or ESCALATE
    rule: str                        # id of the rule that decided
    reason: str                      # short reason code, shown to agents
    plan: RefundPlan | None = None   # set when action is REFUND


def decide(facts: Facts) -> Decision:
    """Version 1 of the resolver's rules, from March."""
    # TODO(order-support): support moved to a newer policy (see docs/). Rewrite these rules to follow it.
    if facts.never_arrived:
        return Decision(REFUND, "v1-never-arrived", "never_arrived", RefundPlan("full"))
    if facts.missing or facts.wrong:
        items = tuple((sku, qty, 100) for sku, qty in {**facts.missing, **facts.wrong}.items())
        return Decision(REFUND, "v1-items", "items", RefundPlan("items", items=items))
    if facts.minutes_late > 30:
        return Decision(REFUND, "v1-late", "late", RefundPlan("food", percent=20))
    return Decision(CLOSE, "v1-default", "no_refund_due")
