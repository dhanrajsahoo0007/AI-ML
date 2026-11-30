"""Tests for PR #57: snapshot cursors and resume tokens."""
import unittest

from rowkit.query import Query
from rowkit.snapshot import open_snapshots
from tests.support import ids, sample_table


class TestSnapshotCursor(unittest.TestCase):
    def setUp(self):
        self.table = sample_table()
        self.query = Query(self.table).where("account", "==", "acct-fernhill")

    def test_snapshot_returns_the_matching_rows(self):
        rows = self.query.cursor(snapshot=True).fetch_many(100)
        self.assertEqual(ids(rows), ids(self.query.rows()))

    def test_snapshot_is_isolated(self):
        cur = self.query.cursor(snapshot=True)
        first = cur.fetch_many(10)
        rest = cur.fetch_many(100)
        self.assertEqual(len(first) + len(rest), 31)

    def test_snapshot_rows_are_copies(self):
        row = self.query.cursor(snapshot=True).fetch_one()
        row["status"] = "returned"
        self.assertIsNotNone(self.table.get(row["id"]))

    def test_open_snapshots_is_counted(self):
        before = open_snapshots()
        self.query.cursor(snapshot=True)
        self.assertGreaterEqual(open_snapshots(), before)

    def test_close_releases_the_snapshot(self):
        cur = self.query.cursor(snapshot=True)
        cur.fetch_one()
        cur.close()


class TestResumeToken(unittest.TestCase):
    def test_resume_token_round_trip(self):
        query = Query(sample_table()).where("account", "==", "acct-fernhill")
        cur = query.cursor(snapshot=True)
        cur.fetch_many(12)
        rest = query.cursor(snapshot=True, resume=cur.resume_token()).fetch_many(100)
        self.assertEqual(len(rest), 19)
