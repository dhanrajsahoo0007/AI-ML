"""Command line: screen a transactions file against a rules file and print one decision per line.

    python3 -m screening data/rules.txt data/transactions.csv
"""
from __future__ import annotations

import argparse
import sys
from collections import Counter
from typing import TextIO

from .engine import RuleEngine
from .errors import DataError, RuleSyntaxError
from .loader import load_transactions


def main(argv: list[str] | None = None, out: TextIO | None = None, err: TextIO | None = None) -> int:
    """Run the CLI. Returns the process exit code: 0 on success."""
    out = out or sys.stdout
    err = err or sys.stderr
    ap = argparse.ArgumentParser(prog="screening", description=__doc__.splitlines()[0])
    ap.add_argument("rules", help="rules file, one '<action>: <condition>' per line")
    ap.add_argument("transactions", help="CSV file of transactions")
    ap.add_argument("--summary", action="store_true", help="print counts per action instead of every decision")
    args = ap.parse_args(argv)

    # Expected failures become one readable line and exit code 2; anything else is a bug and should crash.
    try:
        engine = RuleEngine.from_file(args.rules)
    except (RuleSyntaxError, OSError) as exc:
        print(f"{args.rules}: {exc}", file=err)
        return 2
    try:
        txns = load_transactions(args.transactions)
    except (DataError, OSError) as exc:
        print(f"{args.transactions}: {exc}", file=err)
        return 2
    decisions = engine.screen_all(txns)

    if args.summary:
        counts = Counter(d.action.value for d in decisions)
        for action in ("block", "review", "allow"):
            print(f"{action}\t{counts.get(action, 0)}", file=out)
        return 0
    print("txn_id,action,rule_line", file=out)
    for d in decisions:
        print(f"{d.txn_id},{d.action.value},{'' if d.rule_line is None else d.rule_line}", file=out)
    return 0
