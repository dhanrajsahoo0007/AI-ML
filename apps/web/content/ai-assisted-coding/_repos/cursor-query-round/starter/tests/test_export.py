import csv
import io
import unittest

from rowkit.export import export_statement
from tests.support import sample_table


class TestExport(unittest.TestCase):
    def test_every_transfer_once_with_two_decimals(self):
        out = io.StringIO()
        written = export_statement(sample_table(), "acct-fernhill", out, page_size=8)
        rows = list(csv.DictReader(io.StringIO(out.getvalue())))
        self.assertEqual(written, 31)
        self.assertEqual(len({r["id"] for r in rows}), 31)
        self.assertTrue(all(len(r["amount"].split(".")[1]) == 2 for r in rows))
