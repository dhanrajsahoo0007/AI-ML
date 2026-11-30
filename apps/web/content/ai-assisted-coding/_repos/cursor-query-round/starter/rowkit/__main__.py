"""Print one statement page, or an account's totals by status.

    python3 -m rowkit data/transfers.json acct-fernhill --page-size 5 [--token T]
    python3 -m rowkit data/transfers.json acct-fernhill --totals
"""
from __future__ import annotations

import argparse
import sys

from rowkit.errors import RowkitError
from rowkit.loader import load_table
from rowkit.reconcile import totals_by_status
from rowkit.statements import statement_page


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m rowkit")
    parser.add_argument("path")
    parser.add_argument("account")
    parser.add_argument("--page-size", type=int, default=50)
    parser.add_argument("--token")
    parser.add_argument("--totals", action="store_true", help="print totals by status instead of a page")
    args = parser.parse_args(argv)
    try:
        table = load_table(args.path)
        if args.totals:
            for status, total in sorted(totals_by_status(table, args.account).items()):
                print(f"{status:<9} {total:>10}")
            return 0
        page = statement_page(table, args.account, args.token, args.page_size)
    except RowkitError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    for row in page.rows:
        print(f"{row['created_at']}  {row['id']}  {row['amount']:>9} {row['currency']}  {row['status']}")
    print(f"next_token: {page.next_token}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
