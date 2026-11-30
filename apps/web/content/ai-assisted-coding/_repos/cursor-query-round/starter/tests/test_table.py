import unittest
from decimal import Decimal

from rowkit.errors import QueryError
from rowkit.loader import TRANSFER_COLUMNS
from rowkit.table import Table
from tests.support import ids, sample_table, small_table


class TestTable(unittest.TestCase):
    def test_sample_loads_with_decimal_amounts(self):
        table = sample_table()
        self.assertEqual(len(table), 72)
        self.assertTrue(all(isinstance(row["amount"], Decimal) for row in table.scan()))

    def test_scan_is_in_id_order(self):
        table = small_table(0)
        for i in (5, 1, 3):
            table.insert({"id": f"tr-{i:03d}", "account": "a", "amount": Decimal("1"),
                          "currency": "EUR", "created_at": 1, "status": "settled"})
        self.assertEqual(ids(table.scan()), ["tr-001", "tr-003", "tr-005"])

    def test_get_returns_a_copy(self):
        table = small_table(1)
        table.get("tr-000")["amount"] = Decimal("0")
        self.assertEqual(table.get("tr-000")["amount"], Decimal("10.00"))
        self.assertIsNone(table.get("tr-999"))

    def test_update_and_delete(self):
        table = small_table(3)
        table.update("tr-001", status="returned")
        self.assertEqual(table.get("tr-001")["status"], "returned")
        table.delete("tr-001")
        self.assertEqual(ids(table.scan()), ["tr-000", "tr-002"])
        with self.assertRaises(KeyError):
            table.delete("tr-001")

    def test_bad_rows_are_refused(self):
        table = small_table(1)
        with self.assertRaises(QueryError):
            table.insert(dict(table.get("tr-000")))           # duplicate id
        with self.assertRaises(QueryError):
            table.update("tr-000", colour="red")              # unknown column
        with self.assertRaises(QueryError):
            table.update("tr-000", id="tr-777")               # ids never change
        with self.assertRaises(QueryError):
            Table(TRANSFER_COLUMNS).insert({"id": "tr-1"})    # missing columns
