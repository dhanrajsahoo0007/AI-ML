"""Part 4: INC-2291. Statement pages while the payouts service and the expire-holds job write.

README: every row that exists and is unchanged for the whole paging session appears exactly once, in
order. Rows inserted or deleted during the session may or may not appear. Writes run on another thread
between page requests.
"""
import unittest

from checks.support import (ids, in_order, on_another_thread, page_ids, read_pages, table_of, transfer,
                            v1_token)
from rowkit.errors import InvalidTokenError
from rowkit.pages import paginate
from rowkit.query import Query
from rowkit.statements import statement_page

ACCOUNT = "acct-quill"


def busy_account(n: int = 30) -> list:
    """n transfers on ACCOUNT, three in each second, plus a few on another account."""
    rows = [transfer(f"tr-{i:03d}", account=ACCOUNT, created_at=10_000 + i // 3) for i in range(n)]
    rows += [transfer(f"tr-x{i:02d}", account="acct-other", created_at=10_000 + i) for i in range(5)]
    return rows


def newest_first(rows) -> list:
    return in_order([r for r in rows if r["account"] == ACCOUNT], "created_at", descending=True)


class TestStatementPagesDuringWrites(unittest.TestCase):
    def export(self, table, between, page_size=10) -> list:
        return page_ids(read_pages(lambda token: statement_page(table, ACCOUNT, token, page_size), between=between))

    def assert_each_once(self, seen, must_appear):
        twice = sorted({i for i in seen if seen.count(i) > 1})
        never = [i for i in must_appear if i not in seen]
        self.assertEqual({"listed twice": twice, "never listed": never}, {"listed twice": [], "never listed": []})

    def test_new_transfers_during_an_export_cause_no_duplicates(self):
        rows = busy_account()
        table = table_of(rows)

        def payouts(number, page):
            if number == 0:
                on_another_thread(self, lambda: [table.insert(transfer(f"tr-n{i}", account=ACCOUNT,
                                                                       created_at=20_000 + i)) for i in range(4)])

        seen = self.export(table, payouts)
        self.assert_each_once(seen, newest_first(rows))

    def test_holds_expired_during_an_export_cause_no_misses(self):
        rows = busy_account()
        table = table_of(rows)
        listed_on_page_1 = newest_first(rows)[2:5]

        def expire_holds(number, page):
            if number == 0:
                on_another_thread(self, lambda: [table.delete(i) for i in listed_on_page_1])

        seen = self.export(table, expire_holds)
        self.assert_each_once(seen, newest_first(rows))

    def test_last_row_of_a_page_deleted_before_the_next_request(self):
        rows = busy_account()
        table = table_of(rows)

        def delete_last_listed(number, page):
            if number == 0:
                last = page.rows[-1]["id"]
                on_another_thread(self, lambda: table.delete(last))

        self.assertEqual(self.export(table, delete_last_listed), newest_first(rows))

    def test_writes_inside_a_second_shared_by_a_page_boundary(self):
        rows = [transfer(f"tr-{i:03d}", account=ACCOUNT, created_at=30_000) for i in range(0, 48, 2)]
        table = table_of(rows)
        originals = newest_first(rows)

        def churn(number, page):
            if number == 1:
                on_another_thread(self, lambda: (
                    table.insert(transfer("tr-047", account=ACCOUNT, created_at=30_000)),
                    table.insert(transfer("tr-045", account=ACCOUNT, created_at=30_000)),
                    table.insert(transfer("tr-001", account=ACCOUNT, created_at=30_000)),
                    table.delete(originals[0]),
                ))

        seen = self.export(table, churn, page_size=5)
        self.assert_each_once(seen, originals)
        self.assertEqual([i for i in seen if i in originals], originals)


class TestPaginateDuringWrites(unittest.TestCase):
    def test_inserts_and_deletes_before_the_last_listed_row(self):
        rows = [transfer(f"tr-{i:03d}0") for i in range(20)]   # tr-0000, tr-0010, ... room in between
        table = table_of(rows)
        query = Query(table)

        def churn(number, page):
            if number == 0:
                on_another_thread(self, lambda: (table.insert(transfer("tr-0005")), table.insert(transfer("tr-0015")),
                                                 table.delete("tr-0020")))

        seen = page_ids(read_pages(lambda token: paginate(query, 6, token), between=churn))
        self.assertEqual([i for i in seen if i in ids(rows)], ids(rows))
        self.assertEqual(len(seen), len(set(seen)), f"listed twice: {sorted(i for i in set(seen) if seen.count(i) > 1)}")


class TestStatementTokens(unittest.TestCase):
    def test_version_1_statement_token_keeps_working(self):
        rows = busy_account()
        table = table_of(rows)
        page = statement_page(table, ACCOUNT, v1_token(10), page_size=10)
        self.assertEqual(ids(page.rows), newest_first(rows)[10:20])
        rest = page_ids(read_pages(lambda token: statement_page(table, ACCOUNT, token, 10), page.next_token))
        self.assertEqual(rest, newest_first(rows)[20:])

    def test_statement_token_is_bound_to_its_account(self):
        table = table_of(busy_account())
        token = statement_page(table, ACCOUNT, None, page_size=5).next_token
        with self.assertRaises(InvalidTokenError):
            statement_page(table, "acct-other", token, page_size=5)

    def test_order_is_newest_first_ties_by_id_descending(self):
        rows = busy_account()
        table = table_of(rows)
        seen = page_ids(read_pages(lambda token: statement_page(table, ACCOUNT, token, 7)))
        self.assertEqual(seen, newest_first(rows))
