"""Send one request to the app from the shell and print the response.

    python3 -m wrenlib "GET /books?branch=elm&page_size=5"
    python3 -m wrenlib --today 2026-03-20 "GET /reports/overdue"
"""
from __future__ import annotations

import argparse
import json
import sys
from datetime import date
from urllib.parse import parse_qsl, urlsplit

from . import config
from .app import create_app


def parse_request_line(line: str) -> dict:
    """'GET /books?q=salt' -> a request dict. The method may be left out; it defaults to GET."""
    method, _, target = line.strip().partition(" ")
    if not target:
        method, target = "GET", method
    parts = urlsplit(target)
    return {
        "method": method.upper(),
        "path": parts.path or "/",
        "query": dict(parse_qsl(parts.query, keep_blank_values=True)),
    }


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m wrenlib", description="Send one request to the app.")
    parser.add_argument("request", help='for example "GET /books?branch=elm"')
    parser.add_argument("--data", help="data folder (default: data/)")
    parser.add_argument("--today", default=config.SNAPSHOT_DATE.isoformat(),
                        help="the date the app treats as today (default: the sample's export date)")
    args = parser.parse_args(argv)
    app = create_app(args.data, today=date.fromisoformat(args.today))
    response = app.handle(parse_request_line(args.request))
    print(json.dumps(response, indent=2, ensure_ascii=False))
    return 0 if response["status"] < 400 else 1


if __name__ == "__main__":
    sys.exit(main())
