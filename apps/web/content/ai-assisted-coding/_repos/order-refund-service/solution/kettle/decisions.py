"""What to do with a ticket: refund, close or escalate, following support policy v3 (docs/support-policy.md).

The rules are data: one row per policy rule, in the policy's order, in the policy's words. The first rule that
applies decides, and the decision carries the rule's id, so a support lead can read RULES (or `explain()`) next
to the policy and see why any ticket went the way it did.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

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

    kind "full": everything paid that is not refunded yet. kind "food": `percent` of the food. kind "items":
    the (sku, quantity, percent) entries in `items`.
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


def _in_full(f: Facts) -> RefundPlan:
    return RefundPlan("full")


def _the_items(f: Facts) -> RefundPlan:
    """Missing items at 100% of their price, wrong items at 50% (the customer keeps them)."""
    missing = [(sku, qty, 100) for sku, qty in sorted(f.missing.items())]
    wrong = [(sku, qty, 50) for sku, qty in sorted(f.wrong.items())]
    return RefundPlan("items", items=tuple(missing + wrong))


def _share_of_food(percent: int) -> Callable[[Facts], RefundPlan]:
    return lambda f: RefundPlan("food", percent=percent)


@dataclass(frozen=True)
class Rule:
    id: str
    when: str                                         # the policy's words, for people
    applies: Callable[[Facts], bool]                  # the same test, for the resolver
    action: str
    reason: str
    plan: Callable[[Facts], RefundPlan] | None = None


RULES = (
    Rule("SP-1", "account on a Trust and Safety hold", lambda f: f.account_flagged, ESCALATE, "account_flagged"),
    Rule("SP-2", "3 or more refunds in the last 30 days", lambda f: f.refunds_30d >= 3, ESCALATE,
         "refund_history"),
    Rule("SP-3", "courier has not marked it delivered", lambda f: not f.delivered, ESCALATE, "not_delivered"),
    Rule("SP-4", "never arrived, and there is a drop-off photo", lambda f: f.never_arrived and f.dropoff_photo,
         ESCALATE, "photo_on_file"),
    Rule("SP-5", "never arrived", lambda f: f.never_arrived, REFUND, "never_arrived", _in_full),
    Rule("SP-6", "items missing or wrong", lambda f: bool(f.missing or f.wrong), REFUND, "items", _the_items),
    Rule("SP-7", "45 minutes or more after the promised time", lambda f: f.minutes_late >= 45, REFUND,
         "very_late", _share_of_food(50)),
    Rule("SP-8", "20 to 44 minutes after the promised time", lambda f: f.minutes_late >= 20, REFUND, "late",
         _share_of_food(25)),
    Rule("SP-9", "none of the above", lambda f: True, CLOSE, "no_refund_due"),
)


def decide(facts: Facts) -> Decision:
    """The first rule that applies decides. SP-9 always applies, so every ticket gets a decision."""
    rule = next(r for r in RULES if r.applies(facts))
    return Decision(rule.action, rule.id, rule.reason, rule.plan(facts) if rule.plan else None)


def explain() -> str:
    """The rules as a support lead reads them, in the order they are checked."""
    return "\n".join(f"{r.id}  {r.when:<46} {r.action:<8} {r.reason}" for r in RULES)
