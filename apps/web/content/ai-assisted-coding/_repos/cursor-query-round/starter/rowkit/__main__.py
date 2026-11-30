"""Print one statement page.

    python3 -m rowkit data/transfers.json acct-fernhill --page-size 5 [--token T]
"""
from __future__ import annotations

import argparse
import sys

from rowkit.errors import RowkitError
from rowkit.loader import load_table
from rowkit.statements import statement_page


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m rowkit")
    parser.add_argument("path")
    parser.add_argument("account")
    parser.add_argument("--page-size", type=int, default=50)
    parser.add_argument("--token")
    args = parser.parse_args(argv)
    try:
        page = statement_page(load_table(args.path), args.account, args.token, args.page_size)
    except RowkitError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    for row in page.rows:
        print(f"{row['created_at']}  {row['id']}  {row['amount']:>9} {row['currency']}  {row['status']}")
    print(f"next_token: {page.next_token}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
