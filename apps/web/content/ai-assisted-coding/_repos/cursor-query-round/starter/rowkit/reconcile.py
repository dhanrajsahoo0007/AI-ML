"""Nightly reconciliation: rowkit's totals per account and status against the ledger's.

Written by the reconciliation team (RK-41 came from here). It reads rows with a
plain for loop over a cursor, the way the cursor docs say to.
"""
from __future__ import annotations

from collections import defaultdict
from decimal import Decimal

from rowkit.query import Query


def totals_by_status(table, account: str) -> dict:
    totals: dict = defaultdict(Decimal)
    for row in Query(table).where("account", "==", account).cursor():
        totals[row["status"]] += row["amount"]
    return dict(totals)


def compare(table, account: str, ledger: dict) -> list:
    """One line per status whose total differs from the ledger's. Empty when they agree."""
    ours = totals_by_status(table, account)
    problems = []
    for status in sorted(set(ours) | set(ledger)):
        mine, theirs = ours.get(status, Decimal("0")), ledger.get(status, Decimal("0"))
        if mine != theirs:
            problems.append(f"{account} {status}: rowkit {mine}, ledger {theirs}, off by {mine - theirs}")
    return problems
