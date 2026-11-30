"""Write the results: canonical.csv, review.csv and the summary lines the command prints."""
from __future__ import annotations

import csv

from recon.models import FIELDS


def summary_lines(records, result, metrics=None) -> list[str]:
    """key=value lines: counts first, then every metric, floats to 4 places.

    largest_group and singletons are there to catch the two classic failures at a glance: one group that swallowed
    a household or an office, and a matcher that merges nobody.
    """
    sizes = [len(group) for group in result.groups]
    lines = [
        f"records={len(records)}",
        f"comparisons={result.comparisons}",
        f"groups={len(result.groups)}",
        f"largest_group={max(sizes, default=0)}",
        f"singletons={sizes.count(1)}",
        f"review={len(result.review)}",
    ]
    for key in sorted(metrics or {}):
        value = metrics[key]
        lines.append(f"{key}={value:.4f}" if isinstance(value, float) else f"{key}={value}")
    return lines


def write_canonical(path, canonical) -> None:
    """One row per person: the four values, the record each came from, and every record id in the group."""
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["person", *FIELDS, *(f"{name}_from" for name in FIELDS), "records"])
        for n, person in enumerate(canonical, start=1):
            values = [getattr(person, name) or "" for name in FIELDS]
            sources = [person.provenance.get(name) or "" for name in FIELDS]
            w.writerow([f"P{n:05d}", *values, *sources, ";".join(person.record_ids)])


def write_review(path, review, records) -> None:
    """One row per pair a person must look at, with both records' values side by side as the sources wrote them."""
    by_id = {r.record_id: r for r in records}
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["record_a", "record_b", "score", "reason", *(f"{name}_{side}" for name in FIELDS for side in "ab")])
        for item in review:
            a, b = by_id.get(item.a), by_id.get(item.b)
            sides = [getattr(r, name).strip() if r else "" for name in FIELDS for r in (a, b)]
            w.writerow([item.a, item.b, f"{item.score:.2f}", item.reason, *sides])
