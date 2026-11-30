"""Run the service once on a file, with the stub model:

    python3 -m categoriser data/tickets.csv /tmp/tickets.json
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from .clock import FakeClock
from .handler import handle
from .llm import StubLLM

STUB_SCRIPT = Path(__file__).resolve().parent.parent / "data" / "stub_script.json"


def main(argv: list[str] | None = None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 2:
        print("usage: python3 -m categoriser <tickets.csv> <output.json>", file=sys.stderr)
        return 2
    clock = FakeClock()
    llm = StubLLM.from_file(STUB_SCRIPT, clock)
    request = {"method": "POST", "body": {"input_path": args[0], "output_path": args[1]}}
    response = handle(request, llm=llm, clock=clock)
    print(json.dumps(response, indent=2))
    return 0 if response["status"] == 200 else 1


if __name__ == "__main__":
    raise SystemExit(main())
