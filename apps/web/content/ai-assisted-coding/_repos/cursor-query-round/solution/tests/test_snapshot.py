"""Snapshot cursors and resume tokens (PR #57, after review).

Every isolation test writes between opening the cursor and reading it. A test that writes nothing passes
whether or not the snapshot works.
"""
import unittest
from decimal import Decimal

from rowkit.errors import InvalidTokenError
from rowkit.query import Query
from tests.support import ids, small_table


class TestSnapshotIsolation(unittest.TestCase):
    def setUp(self):
        self.table = small_table(10)
        self.query = Query(self.table)

    def test_update_before_the_first_read_is_not_seen(self):
        cur = self.query.cursor(snapshot=True)
        self.table.update("tr-003", amount=Decimal("0.01"), status="returned")
        row = {r["id"]: r for r in cur.fetch_many(20)}["tr-003"]
        self.assertEqual((row["amount"], row["status"]), (Decimal("10.00"), "settled"))

    def test_update_after_the_first_read_is_not_seen(self):
        cur = self.query.cursor(snapshot=True)
        cur.fetch_one()
        self.table.update("tr-007", amount=Decimal("0.01"))
        self.assertEqual({r["id"]: r for r in cur.fetch_many(20)}["tr-007"]["amount"], Decimal("10.00"))

    def test_insert_and_delete_after_open(self):
        cur = Query(self.table).cursor(snapshot=True)
        self.table.delete("tr-004")
        self.table.insert({**self.table.get("tr-000"), "id": "tr-000a"})
        self.assertEqual(ids(cur.fetch_many(20)), [f"tr-{i:03d}" for i in range(10)])


class TestResumeTokens(unittest.TestCase):
    def setUp(self):
        self.table = small_table(10)
        self.query = Query(self.table).where("account", "==", "acct-test")

    def resume(self, token):
        return ids(self.query.cursor(snapshot=True, resume=token).fetch_many(20))

    def test_resume_continues_after_the_last_row_returned(self):
        cur = self.query.cursor(snapshot=True)
        cur.fetch_many(4)
        cur.peek()   # a peeked row is not returned yet
        self.assertEqual(self.resume(cur.resume_token()), [f"tr-{i:03d}" for i in range(4, 10)])

    def test_writes_before_the_resume_point_shift_nothing(self):
        cur = self.query.cursor(snapshot=True)
        cur.fetch_many(4)
        token = cur.resume_token()
        self.table.delete("tr-001")
        self.table.insert({**self.table.get("tr-000"), "id": "tr-000a"})
        self.assertEqual(self.resume(token), [f"tr-{i:03d}" for i in range(4, 10)])

    def test_token_from_another_query_is_refused(self):
        cur = self.query.cursor(snapshot=True)
        cur.fetch_one()
        other = Query(self.table).where("status", "==", "settled")
        with self.assertRaises(InvalidTokenError):
            other.cursor(resume=cur.resume_token())

    def test_tokens_are_url_safe(self):
        cur = Query(self.table).cursor(snapshot=True)
        for _ in range(10):
            cur.fetch_one()
            self.assertRegex(cur.resume_token(), r"^[A-Za-z0-9_-]+$")
