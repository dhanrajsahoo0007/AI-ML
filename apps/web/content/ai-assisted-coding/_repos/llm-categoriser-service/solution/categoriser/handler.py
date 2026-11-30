"""POST /v1/categorise: read a CSV export, categorise every ticket, write the tickets out as JSON.

The HTTP server is not in this repo. It turns each request into a dict and calls handle():

    request  = {"method": "POST", "body": {"input_path": "...", "output_path": "..."}}
    response = {"status": 200, "body": {...the job summary...}}

Every check that can fail without a model call runs before the first call.
"""
from __future__ import annotations

import json
import logging
import os
from pathlib import Path

from .config import Config
from .csv_reader import CsvFormatError, read_tickets
from .models import Result
from .pipeline import run_job

log = logging.getLogger("categoriser")


def handle(request: dict, *, llm, clock, config: Config | None = None) -> dict:
    config = config or Config()
    if not isinstance(request, dict):
        return _error(400, "bad_request", "the request must be an object")
    if request.get("method") != "POST":
        return _error(405, "method_not_allowed")
    paths = _paths(request.get("body"))
    if paths is None:
        return _error(400, "bad_request", "input_path and output_path must be non-empty strings")
    input_path, output_path = paths
    if not output_path.parent.is_dir():
        return _error(400, "bad_request", "the output folder does not exist")
    if not input_path.is_file():
        return _error(404, "input_not_found")
    try:
        tickets = read_tickets(input_path)
    except CsvFormatError as exc:
        return _error(400, "bad_csv", str(exc))
    try:
        report = run_job(tickets, llm=llm, clock=clock, config=config)
        write_output(output_path, report.results)
    except Exception:
        # Not a bad ticket: a bug, or an error the client does not document. Fail loudly; leave the old file alone.
        log.exception("categorise job failed")
        return _error(500, "internal_error")
    return {"status": 200, "body": report.summary()}


def write_output(path: Path, results: list[Result]) -> None:
    """Write the whole file or nothing: no reader sees half a file, and a failed run leaves the last one."""
    rows = [result.to_json() for result in results]
    partial = path.with_name(f".{path.name}.partial")
    partial.write_text(json.dumps(rows, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    os.replace(partial, path)


def _paths(body) -> tuple[Path, Path] | None:
    if not isinstance(body, dict):
        return None
    values = (body.get("input_path"), body.get("output_path"))
    if not all(isinstance(value, str) and value.strip() for value in values):
        return None
    return Path(values[0]), Path(values[1])


def _error(status: int, code: str, detail: str | None = None) -> dict:
    body = {"error": code}
    if detail:
        body["detail"] = detail
    return {"status": status, "body": body}
