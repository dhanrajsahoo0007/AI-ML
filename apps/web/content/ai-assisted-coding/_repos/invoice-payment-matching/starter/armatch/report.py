"""The two reports finance reads each morning, as CSV.

The matches report is the audit trail: which rule put how much of which
payment on which invoice. The unmatched report is what finance still has to
sort out by hand.
"""
import csv

from armatch.models import EXACT, MEMO, TOLERANCE, MatchResult
from armatch.money import ZERO, fmt

MATCH_COLUMNS = ["payment_id", "invoice_id", "rule", "applied"]
UNMATCHED_COLUMNS = ["kind", "id", "customer_id", "date", "amount", "reason"]


def write_matches(result: MatchResult, out) -> None:
    """One row per allocation. Payments in bank-file order."""
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(MATCH_COLUMNS)
    for outcome in result.outcomes:
        for allocation in outcome.allocations:
            writer.writerow([allocation.payment_id, allocation.invoice_id, allocation.rule,
                             fmt(allocation.amount)])


def write_unmatched(result: MatchResult, out) -> None:
    """Payments with money we could not apply, then invoices still open."""
    raise NotImplementedError("part 4: the unmatched report")


def write_summary(result: MatchResult, out) -> None:
    """A few lines for a person: what each rule matched and what is left over.

    The CLI prints this to stderr, so the two CSV reports on stdout stay clean.
    """
    count = {rule: 0 for rule in (MEMO, EXACT, TOLERANCE)}
    total = {rule: ZERO for rule in (MEMO, EXACT, TOLERANCE)}
    for outcome in result.outcomes:
        for allocation in outcome.allocations:
            count[allocation.rule] = count.get(allocation.rule, 0) + 1
            total[allocation.rule] = total.get(allocation.rule, ZERO) + allocation.amount
    received = sum((outcome.payment.amount for outcome in result.outcomes), ZERO)
    unapplied = sum((outcome.unapplied for outcome in result.outcomes), ZERO)
    still_open = result.still_open()
    owed = sum((amount for _, amount in still_open), ZERO)
    print(f"{len(result.outcomes)} payments, {fmt(received)} received", file=out)
    for rule in count:
        print(f"  {rule:<10} {count[rule]:>4} allocations {fmt(total[rule]):>12}", file=out)
    print(f"  {'unapplied':<10} {fmt(unapplied):>30}", file=out)
    print(f"{len(still_open)} invoices still open, {fmt(owed)} owed", file=out)
