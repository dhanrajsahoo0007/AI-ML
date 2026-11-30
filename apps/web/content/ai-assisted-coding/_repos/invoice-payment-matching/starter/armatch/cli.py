"""python3 -m armatch <invoices.csv> <payments.jsonl> [--tolerance 5.00] [--out-dir DIR]

Prints the matches report, a blank line, then the unmatched report on stdout
(or writes matches.csv and unmatched.csv into --out-dir, for the nightly job),
and a short summary for people on stderr.
Exit codes: 0 done, 2 a bad input file or a bad option.
"""
import argparse
import sys
from pathlib import Path

from armatch.loader import DataError, load_invoices, load_payments
from armatch.matcher import Matcher
from armatch.money import parse_money
from armatch.report import write_matches, write_summary, write_unmatched


def main(argv=None, out=None, err=None) -> int:
    out = out if out is not None else sys.stdout
    err = err if err is not None else sys.stderr
    parser = argparse.ArgumentParser(prog="armatch", description="Match bank payments to invoices.")
    parser.add_argument("invoices", help="the invoice file from billing (CSV)")
    parser.add_argument("payments", help="the bank file (JSON lines)")
    parser.add_argument("--tolerance", default="0.00", help="largest difference a no-id match may have")
    parser.add_argument("--out-dir", help="write matches.csv and unmatched.csv here instead of printing them")
    args = parser.parse_args(argv)
    try:
        tolerance = parse_money(args.tolerance)
    except ValueError as exc:
        print(f"armatch: --tolerance: {exc}", file=err)
        return 2
    try:
        invoices = load_invoices(args.invoices)
        payments = load_payments(args.payments)
    except (DataError, OSError) as exc:
        print(f"armatch: {exc}", file=err)
        return 2
    result = Matcher(invoices, tolerance=tolerance).match(payments)
    if args.out_dir:
        folder = Path(args.out_dir)
        folder.mkdir(parents=True, exist_ok=True)
        with open(folder / "matches.csv", "w", encoding="utf-8", newline="") as handle:
            write_matches(result, handle)
        with open(folder / "unmatched.csv", "w", encoding="utf-8", newline="") as handle:
            write_unmatched(result, handle)
    else:
        write_matches(result, out)
        out.write("\n")
        write_unmatched(result, out)
    write_summary(result, err)
    return 0
