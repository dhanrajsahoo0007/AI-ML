"""Helpers for the grader suite. Uses only the names in the README's interface section."""
from contextlib import contextmanager
from datetime import date
from functools import lru_cache
from itertools import combinations, islice
from pathlib import Path

from recon.models import PersonRecord

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
FIELDS = ("name", "email", "phone", "address")
TRUSTED = {"billing", "crm"}

# The numbers the README promises.
PRECISION_FLOOR = 0.90
RECALL_FLOOR = 0.75
MAX_PAIRS_MEDIUM = 50_000
MAX_SECONDS_MEDIUM = 20
MAX_GROUP_SIZE = 8
RECORDS_PER_REVIEW_PAIR = 5


def rec(record_id, name="", email="", phone="", address="", updated="2026-01-01"):
    """A PersonRecord; the source is the part of record_id before the colon."""
    return PersonRecord(record_id=record_id, source=record_id.split(":")[0], name=name, email=email, phone=phone,
                        address=address, updated=date.fromisoformat(updated))


@lru_cache(maxsize=None)
def sample_records():
    from recon.loaders import load_sources
    return tuple(load_sources(DATA / "sample"))


@lru_cache(maxsize=None)
def sample_truth():
    from recon.loaders import load_truth
    return load_truth(DATA / "sample" / "truth.csv")


@lru_cache(maxsize=None)
def sample_result():
    """The pipeline's result on data/sample, computed once for the whole suite."""
    from recon.pipeline import run
    return run(list(sample_records()))


def count_up_to(iterable, limit):
    """How many items the iterable yields, but stop counting at limit + 1."""
    return sum(1 for _ in islice(iter(iterable), limit + 1))


def pairs_of(groups, keep):
    out = set()
    for group in groups:
        out.update(combinations(sorted(set(r for r in group if r in keep)), 2))
    return out


def precision_recall(groups, truth):
    """The grader's own pairwise precision and recall over labelled records."""
    predicted = pairs_of(groups, truth)
    people = {}
    for record_id, person in truth.items():
        people.setdefault(person, []).append(record_id)
    actual = pairs_of(people.values(), truth)
    tp = len(predicted & actual)
    precision = tp / len(predicted) if predicted else 1.0
    recall = tp / len(actual) if actual else 1.0
    return precision, recall


def group_of(groups, record_id):
    for group in groups:
        if record_id in group:
            return set(group)
    raise AssertionError(f"{record_id} is in no group")


@contextmanager
def case(**labels):
    """Like TestCase.subTest, but a failure fails the test itself, so every test runner counts it."""
    try:
        yield
    except AssertionError as exc:
        raise AssertionError(f"{labels}: {exc}") from None
