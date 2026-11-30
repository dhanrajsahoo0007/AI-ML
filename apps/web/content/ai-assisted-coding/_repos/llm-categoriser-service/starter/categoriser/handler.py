"""POST /v1/categorise: read a CSV export, categorise every ticket, write the tickets out as JSON.

The HTTP server is not in this repo. It turns each request into a dict and calls handle():

    request  = {"method": "POST", "body": {"input_path": "...", "output_path": "..."}}
    response = {"status": 200, "body": {...the job summary...}}
"""
from __future__ import annotations

import json
from pathlib import Path

from .config import Config
from .csv_reader import read_tickets
from .models import Result
from .pipeline import run_job


def handle(request: dict, *, llm, clock, config: Config | None = None) -> dict:
    config = config or Config()
    body = request["body"]
    tickets = read_tickets(Path(body["input_path"]))
    report = run_job(tickets, llm=llm, clock=clock, config=config)
    write_output(Path(body["output_path"]), report.results)
    return {"status": 200, "body": report.summary()}


def write_output(path: Path, results: list[Result]) -> None:
    rows = [result.to_json() for result in results]
    path.write_text(json.dumps(rows, indent=2, ensure_ascii=False), encoding="utf-8")
