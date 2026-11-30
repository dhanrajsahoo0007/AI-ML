"""Part 2: order_by, limit and stable page tokens, on a table nobody writes to."""
import base64
import unittest
from decimal import Decimal

from checks.support import (URL_SAFE, ids, in_order, numbered, page_ids, read_pages, table_of, transfer,
                            v1_token)
from rowkit.errors import InvalidTokenError, QueryError
from rowkit.pages import paginate
from rowkit.query import Query


def tie_rows() -> list:
    """40 transfers, 3 amounts and 3 seconds, inserted out of id order."""
    amounts = ["5.00", "12.30", "12.30", "99.99"]
    return [transfer(f"tr-{(i * 17) % 40:03d}", amount=amounts[i % 4], created_at=2_000 + i % 3)
            for i in range(40)]


def all_pages(query, size, first_token=None) -> list:
    return page_ids(read_pages(lambda token: paginate(query, size, token), first_token))


class TestOrderBy(unittest.TestCase):
    def setUp(self):
        self.rows = tie_rows()
        self.table = table_of(self.rows)

    def test_ascending_ties_broken_by_id(self):
        got = Query(self.table).order_by("amount").cursor().fetch_many(100)
        self.assertEqual(ids(got), in_order(self.rows, "amount"))

    def test_descending_ties_broken_by_id_descending(self):
        got = Query(self.table).order_by("amount", descending=True).cursor().fetch_many(100)
        self.assertEqual(ids(got), in_order(self.rows, "amount", descending=True))

    def test_order_with_a_filter(self):
        query = Query(self.table).where("amount", "==", Decimal("12.30")).order_by("created_at", descending=True)
        want = in_order([r for r in self.rows if r["amount"] == Decimal("12.30")], "created_at", descending=True)
        self.assertEqual(ids(query.cursor().fetch_many(100)), want)

    def test_amounts_sort_as_numbers(self):
        table = table_of([transfer("tr-1", amount="100.00"), transfer("tr-2", amount="9.50"),
                          transfer("tr-3", amount="10.00")])
        self.assertEqual(ids(Query(table).order_by("amount").cursor().fetch_many(10)), ["tr-2", "tr-3", "tr-1"])

    def test_a_second_order_by_replaces_the_first(self):
        query = Query(self.table).order_by("amount").order_by("created_at")
        self.assertEqual(ids(query.cursor().fetch_many(100)), in_order(self.rows, "created_at"))

    def test_unknown_field_is_a_query_error(self):
        with self.assertRaises(QueryError):
            Query(self.table).order_by("colour").cursor()

    def test_builders_return_new_queries(self):
        plain = Query(self.table)
        plain.order_by("amount", descending=True)
        plain.limit(3)
        self.assertEqual(ids(plain.cursor().fetch_many(100)), sorted(r["id"] for r in self.rows))


class TestLimit(unittest.TestCase):
    def setUp(self):
        self.rows = tie_rows()
        self.table = table_of(self.rows)

    def test_limit_caps_every_read(self):
        query = Query(self.table).order_by("amount").limit(3)
        self.assertEqual(ids(query.cursor().fetch_many(100)), in_order(self.rows, "amount")[:3])
        cur = query.cursor()
        cur.fetch_many(2)
        self.assertEqual(cur.fetch_one()["id"], in_order(self.rows, "amount")[2])
        self.assertIsNone(cur.peek())
        self.assertIsNone(cur.fetch_one())
        self.assertEqual(cur.fetch_many(5), [])

    def test_limit_zero_returns_nothing(self):
        self.assertEqual(Query(self.table).limit(0).cursor().fetch_many(10), [])

    def test_bad_limits_are_query_errors(self):
        for bad in (-1, 2.5, "3", None):
            with self.assertRaises(QueryError, msg=f"limit({bad!r})"):
                Query(self.table).limit(bad).cursor()


class TestPaginate(unittest.TestCase):
    def setUp(self):
        self.rows = tie_rows()
        self.table = table_of(self.rows)

    def test_pages_follow_the_query_order(self):
        query = Query(self.table).order_by("amount", descending=True)
        self.assertEqual(all_pages(query, 7), in_order(self.rows, "amount", descending=True))

    def test_rows_sharing_a_value_page_exactly_once(self):
        rows = ([transfer(f"tr-{i:03d}", amount="25.00", created_at=5_000) for i in range(23)]
                + [transfer(f"tr-{i:03d}", amount="7.00", created_at=5_001) for i in range(23, 30)])
        table = table_of(rows)
        for field in ("amount", "created_at"):
            for descending in (False, True):
                for size in (1, 4, 5, 23):
                    query = Query(table).order_by(field, descending=descending)
                    self.assertEqual(all_pages(query, size), in_order(rows, field, descending),
                                     f"order_by({field!r}, descending={descending}), pages of {size}")

    def test_exact_amounts_survive_the_token(self):
        # 12.30 has no exact float value: a token that keeps floats loses part of the tie.
        rows = ([transfer(f"tr-{i:03d}", amount="12.30") for i in range(6)]
                + [transfer(f"tr-{i:03d}", amount="12.31") for i in range(6, 9)])
        query = Query(table_of(rows)).order_by("amount")
        self.assertEqual(all_pages(query, 2), in_order(rows, "amount"))

    def test_no_empty_last_page(self):
        query = Query(table_of(numbered(12))).order_by("created_at")
        pages = read_pages(lambda token: paginate(query, 4, token))
        self.assertEqual([len(page.rows) for page in pages], [4, 4, 4])

    def test_page_tokens_are_url_safe(self):
        query = Query(self.table).order_by("amount")
        tokens = [p.next_token for p in read_pages(lambda token: paginate(query, 3, token)) if p.next_token]
        self.assertTrue(tokens)
        self.assertEqual([t for t in tokens if not URL_SAFE.fullmatch(t)], [])


class TestTokens(unittest.TestCase):
    def test_version_1_token_resumes_at_its_offset(self):
        query = Query(table_of(numbered(10)))
        page = paginate(query, 3, v1_token(4))
        self.assertEqual(ids(page.rows), ["tr-004", "tr-005", "tr-006"])
        self.assertEqual(all_pages(query, 3, page.next_token), ["tr-007", "tr-008", "tr-009"])

    def test_version_1_token_counts_in_the_query_order(self):
        rows = tie_rows()
        query = Query(table_of(rows)).order_by("amount", descending=True)
        page = paginate(query, 5, v1_token(10))
        self.assertEqual(ids(page.rows), in_order(rows, "amount", descending=True)[10:15])

    def test_version_1_token_with_a_bad_offset(self):
        query = Query(table_of(numbered(10)))
        for bad in (-3, "7", 2.0, None):
            with self.assertRaises(InvalidTokenError, msg=f"offset {bad!r}"):
                paginate(query, 3, v1_token(bad))

    def test_unreadable_tokens(self):
        query = Query(table_of(numbered(10)))
        good = paginate(query, 3).next_token
        unknown_version = base64.urlsafe_b64encode(b'{"v": 9}').rstrip(b"=").decode()
        not_an_object = base64.urlsafe_b64encode(b"[1, 2]").rstrip(b"=").decode()
        for bad in ("", "x", "!!!!", good[:-3], good + "AA", unknown_version, not_an_object):
            with self.assertRaises(InvalidTokenError, msg=f"token {bad!r} must not start again from page 1"):
                paginate(query, 3, bad)

    def test_token_only_works_with_its_own_query(self):
        table = table_of(tie_rows())
        token = paginate(Query(table).order_by("amount"), 5).next_token
        others = [
            Query(table).order_by("created_at"),
            Query(table).order_by("amount", descending=True),
            Query(table).where("amount", "==", Decimal("12.30")).order_by("amount"),
        ]
        for other in others:
            with self.assertRaises(InvalidTokenError):
                paginate(other, 5, token)
