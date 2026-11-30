"""Part 3: PR #57, snapshot cursors and resume tokens. Each finding class fails on the PR as opened."""
import gc
import tracemalloc
import unittest
from decimal import Decimal

from checks.support import URL_SAFE, ids, on_another_thread, table_of, transfer
from rowkit.errors import InvalidTokenError
from rowkit.query import Query


def two_accounts():
    """30 transfers, alternating between acct-a (even numbers) and acct-b (odd numbers)."""
    rows = [transfer(f"tr-{i:03d}", account="acct-a" if i % 2 == 0 else "acct-b",
                     amount=f"{10 + i}.00", created_at=3_000 + i) for i in range(30)]
    return rows, table_of(rows)


ACCT_A = [f"tr-{i:03d}" for i in range(0, 30, 2)]


class TestSnapshotIsolation(unittest.TestCase):
    """README: a snapshot is as of the moment cursor(snapshot=True) returns. Writes run on another thread."""

    def setUp(self):
        self.rows, self.table = two_accounts()
        self.query = Query(self.table).where("account", "==", "acct-a")

    def by_id(self, cur) -> dict:
        return {row["id"]: row for row in cur.fetch_many(100)}

    def test_update_after_open_is_not_seen(self):
        cur = self.query.cursor(snapshot=True)
        on_another_thread(self, lambda: self.table.update("tr-004", amount=Decimal("0.01"), status="returned"))
        row = self.by_id(cur)["tr-004"]
        self.assertEqual((row["amount"], row["status"]), (Decimal("14.00"), "settled"))

    def test_update_after_the_first_read_is_not_seen(self):
        cur = self.query.cursor(snapshot=True)
        self.assertEqual(cur.fetch_one()["id"], "tr-000")
        on_another_thread(self, lambda: self.table.update("tr-020", amount=Decimal("0.01")))
        self.assertEqual(self.by_id(cur)["tr-020"]["amount"], Decimal("30.00"))

    def test_row_updated_out_of_the_filter_comes_back_as_it_was(self):
        cur = self.query.cursor(snapshot=True)
        on_another_thread(self, lambda: self.table.update("tr-006", account="acct-b"))
        rows = cur.fetch_many(100)
        self.assertEqual([r["account"] for r in rows if r["id"] == "tr-006"], ["acct-a"])

    def test_insert_after_open_is_not_seen(self):
        cur = self.query.cursor(snapshot=True)
        on_another_thread(self, lambda: self.table.insert(transfer("tr-001a", account="acct-a")))
        self.assertEqual(ids(cur.fetch_many(100)), ACCT_A)

    def test_delete_after_open_still_returns_the_row(self):
        cur = self.query.cursor(snapshot=True)
        on_another_thread(self, lambda: self.table.delete("tr-010"))
        self.assertEqual(ids(cur.fetch_many(100)), ACCT_A)

    def test_writers_never_wait_for_an_open_snapshot(self):
        cur = self.query.cursor(snapshot=True)
        cur.fetch_one()
        on_another_thread(self, lambda: [self.table.insert(transfer(f"tr-9{i:02d}", account="acct-a"))
                                         for i in range(50)])
        self.assertEqual(ids(cur.fetch_many(100)), ACCT_A[1:])


class TestSnapshotMemory(unittest.TestCase):
    """Closed snapshot cursors must not keep rows alive."""

    TABLE_ROWS = 2_000
    CURSORS = 100
    BUDGET_BYTES = 256 * 1024

    def test_closed_snapshot_cursors_are_released(self):
        rows = [transfer(f"tr-{i:05d}", account="acct-a" if i < 10 else "acct-b") for i in range(self.TABLE_ROWS)]
        query = Query(table_of(rows)).where("account", "==", "acct-a")

        def one_export():
            cur = query.cursor(snapshot=True)
            cur.fetch_one()
            cur.close()

        one_export()   # warm up caches before measuring
        gc.collect()
        tracemalloc.start()
        try:
            gc.collect()
            before = tracemalloc.get_traced_memory()[0]
            for _ in range(self.CURSORS):
                one_export()
            gc.collect()
            retained = tracemalloc.get_traced_memory()[0] - before
        finally:
            tracemalloc.stop()
        self.assertLess(retained, self.BUDGET_BYTES,
                        f"{self.CURSORS} closed snapshot cursors still hold {retained // 1024} KiB")


class TestResumeTokens(unittest.TestCase):
    def setUp(self):
        self.rows, self.table = two_accounts()
        self.query = Query(self.table).where("account", "==", "acct-a")

    def test_token_from_another_query_is_refused(self):
        cur = self.query.cursor(snapshot=True)
        cur.fetch_many(3)
        token = cur.resume_token()
        other = Query(self.table).where("account", "==", "acct-b")
        with self.assertRaises(InvalidTokenError):
            rows = other.cursor(snapshot=True, resume=token).fetch_many(100)
            self.fail("a token from acct-a's cursor was accepted by acct-b's query and returned rows of "
                      f"{sorted({r['account'] for r in rows})}")

    def test_resume_after_a_delete_skips_nothing(self):
        cur = self.query.cursor(snapshot=True)
        first = ids(cur.fetch_many(4))
        token = cur.resume_token()
        on_another_thread(self, lambda: self.table.delete("tr-002"))
        rest = ids(self.query.cursor(snapshot=True, resume=token).fetch_many(100))
        self.assertEqual(first + rest, ACCT_A)

    def test_resume_after_an_insert_repeats_nothing(self):
        cur = self.query.cursor(snapshot=True)
        first = ids(cur.fetch_many(4))
        token = cur.resume_token()
        on_another_thread(self, lambda: self.table.insert(transfer("tr-001b", account="acct-a")))
        rest = ids(self.query.cursor(snapshot=True, resume=token).fetch_many(100))
        self.assertEqual(first + rest, ACCT_A)

    def test_resume_tokens_are_url_safe(self):
        cur = Query(self.table).cursor(snapshot=True)
        bad = []
        for _ in range(30):
            cur.fetch_one()
            token = cur.resume_token()
            if not URL_SAFE.fullmatch(token):
                bad.append(token)
        self.assertEqual(bad, [], "tokens travel in query strings: letters, digits, - and _ only")


class TestSnapshotBasics(unittest.TestCase):
    """What PR #57 gets right must stay right."""

    def setUp(self):
        self.rows, self.table = two_accounts()
        self.query = Query(self.table).where("account", "==", "acct-a")

    def test_snapshot_cursor_reads_the_query_in_order(self):
        self.assertEqual(ids(self.query.cursor(snapshot=True).fetch_many(100)), ACCT_A)

    def test_resume_without_writes_continues_where_it_stopped(self):
        for snapshot in (False, True):
            cur = self.query.cursor(snapshot=snapshot)
            first = ids(cur.fetch_many(6))
            rest = ids(self.query.cursor(snapshot=snapshot, resume=cur.resume_token()).fetch_many(100))
            self.assertEqual(first + rest, ACCT_A, f"snapshot={snapshot}")

    def test_snapshot_rows_are_copies(self):
        row = self.query.cursor(snapshot=True).fetch_one()
        row["amount"] = Decimal("0")
        self.assertEqual(self.table.get(row["id"])["amount"], Decimal("10.00"))
