import unittest
from decimal import Decimal

from rowkit.errors import CursorClosedError
from rowkit.query import Query
from tests.support import ids, sample_table


class TestCursor(unittest.TestCase):
    def setUp(self):
        self.table = sample_table()
        self.query = Query(self.table).where("account", "==", "acct-brindle")
        self.expected = ids(self.query.rows())

    def test_fetch_one_reads_every_row_in_id_order(self):
        cur = self.query.cursor()
        got = []
        while (row := cur.fetch_one()) is not None:
            got.append(row["id"])
        self.assertEqual(got, self.expected)
        self.assertEqual(len(got), 18)

    def test_fetch_many_reads_in_chunks(self):
        cur = self.query.cursor()
        first, rest = cur.fetch_many(10), cur.fetch_many(10)
        self.assertEqual(ids(first + rest), self.expected)
        self.assertEqual(cur.fetch_many(5), [])

    def test_peek_shows_the_next_row_and_keeps_it(self):
        cur = self.query.cursor()
        self.assertEqual(cur.peek()["id"], self.expected[0])
        self.assertEqual(cur.peek()["id"], self.expected[0])

    def test_empty_result(self):
        cur = Query(self.table).where("account", "==", "acct-nobody").cursor()
        self.assertIsNone(cur.peek())
        self.assertIsNone(cur.fetch_one())
        self.assertEqual(cur.fetch_many(3), [])

    def test_closed_cursor_refuses_reads(self):
        cur = self.query.cursor()
        cur.close()
        self.assertTrue(cur.closed)
        with self.assertRaises(CursorClosedError):
            cur.fetch_many(1)

    def test_with_block_closes(self):
        with self.query.cursor() as cur:
            cur.fetch_one()
        self.assertTrue(cur.closed)

    def test_rows_are_copies(self):
        row = self.query.cursor().fetch_one()
        row["amount"] = Decimal("0")
        self.assertNotEqual(self.table.get(row["id"])["amount"], Decimal("0"))
