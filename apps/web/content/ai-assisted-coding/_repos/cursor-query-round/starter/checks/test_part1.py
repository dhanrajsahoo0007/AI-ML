"""Part 1: the cursor contract (README, "How a cursor behaves")."""
import unittest

from checks.support import ids, numbered, table_of
from rowkit.errors import CursorClosedError
from rowkit.query import Query


def cursor_over(n: int):
    return Query(table_of(numbered(n))).cursor()


def expected(n: int) -> list:
    return [f"tr-{i:03d}" for i in range(n)]


class TestIteration(unittest.TestCase):
    def test_for_loop_returns_every_row_once(self):
        for n in (0, 1, 2, 5, 6):
            self.assertEqual([row["id"] for row in cursor_over(n)], expected(n), f"a cursor over {n} rows")

    def test_a_loop_never_yields_none(self):
        rows = list(cursor_over(5))
        self.assertNotIn(None, rows)
        self.assertEqual(len(rows), 5)

    def test_mixed_reads_lose_nothing(self):
        cur = cursor_over(7)
        got = [cur.fetch_one()["id"]]
        got += ids(cur.fetch_many(2))
        got.append(next(cur)["id"])
        got += [row["id"] for row in cur]
        self.assertEqual(got, expected(7))


class TestPeek(unittest.TestCase):
    def test_peek_then_fetch_one_returns_the_same_row(self):
        cur = cursor_over(3)
        self.assertEqual(cur.peek()["id"], "tr-000")
        self.assertEqual(cur.fetch_one()["id"], "tr-000")
        self.assertEqual(cur.fetch_one()["id"], "tr-001")

    def test_peek_never_consumes(self):
        cur = cursor_over(4)
        for _ in range(3):
            self.assertEqual(cur.peek()["id"], "tr-000")
        self.assertEqual(ids(cur.fetch_many(10)), expected(4))

    def test_peek_before_a_loop_keeps_the_row(self):
        cur = cursor_over(4)
        cur.peek()
        self.assertEqual([row["id"] for row in cur], expected(4))

    def test_the_end_stays_the_end(self):
        cur = cursor_over(2)
        cur.fetch_many(2)
        self.assertIsNone(cur.peek())
        self.assertIsNone(cur.fetch_one())
        self.assertEqual(cur.fetch_many(3), [])
        self.assertEqual(list(cur), [])
        self.assertIsNone(cur.peek())


class TestClose(unittest.TestCase):
    READS = {
        "fetch_one": lambda c: c.fetch_one(),
        "peek": lambda c: c.peek(),
        "fetch_many": lambda c: c.fetch_many(1),
        "next": lambda c: next(c),
        "list": lambda c: list(c),
    }

    def test_every_read_after_close_raises(self):
        for name, read in self.READS.items():
            cur = cursor_over(3)
            cur.close()
            with self.assertRaises(CursorClosedError, msg=f"{name}() after close() must raise, not look like the end"):
                read(cur)

    def test_close_after_peek_drops_the_buffered_row(self):
        cur = cursor_over(3)
        cur.peek()
        cur.close()
        with self.assertRaises(CursorClosedError):
            cur.peek()

    def test_close_halfway_raises_instead_of_ending_early(self):
        cur = cursor_over(5)
        cur.fetch_many(2)
        cur.close()
        with self.assertRaises(CursorClosedError):
            cur.fetch_one()

    def test_close_twice_and_with(self):
        cur = cursor_over(2)
        cur.close()
        cur.close()
        self.assertTrue(cur.closed)
        with cursor_over(2) as other:
            other.fetch_one()
        self.assertTrue(other.closed)
        with self.assertRaises(CursorClosedError):
            other.fetch_one()
