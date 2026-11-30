"""Run the stages in order, and the command line.

    python3 -m recon <folder> [--truth truth.csv] [--out <dir>]
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from recon.grouping import candidate_pairs, group_records
from recon.loaders import load_sources, load_truth
from recon.merge import merge_group
from recon.metrics import pair_metrics
from recon.models import Result
from recon.report import summary_lines, write_canonical, write_review
from recon.scoring import score_pair


def run(records) -> Result:
    """Block, score, group, merge. Every record ends up in exactly one group."""
    records = list(records)
    scored = [score_pair(a, b) for a, b in candidate_pairs(records)]
    groups, review = group_records(records, scored)
    by_id = {r.record_id: r for r in records}
    canonical = [merge_group([by_id[record_id] for record_id in group]) for group in groups]
    return Result(groups=groups, canonical=canonical, review=review, comparisons=len(scored))


def main(argv=None, out=None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m recon", description="One record per customer.")
    parser.add_argument("folder", help="a folder holding crm.csv, billing.csv and support.jsonl")
    parser.add_argument("--truth", help="truth.csv, to report precision and recall")
    parser.add_argument("--out", help="a folder to write canonical.csv and review.csv into")
    args = parser.parse_args(argv)
    out = out or sys.stdout

    try:
        records = load_sources(args.folder)
        truth = load_truth(args.truth) if args.truth else None
    except (OSError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 2
    result = run(records)
    metrics = pair_metrics(result.groups, truth) if truth is not None else None
    for line in summary_lines(records, result, metrics):
        print(line, file=out)
    if args.out:
        folder = Path(args.out)
        folder.mkdir(parents=True, exist_ok=True)
        write_canonical(folder / "canonical.csv", result.canonical)
        write_review(folder / "review.csv", result.review, records)
    return 0
