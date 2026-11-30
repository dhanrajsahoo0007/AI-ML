import io
import tempfile
import unittest
from pathlib import Path

from courierpay import cli

DATA = Path(__file__).resolve().parent.parent / "data"

# Worked out by hand from data/events.jsonl and the README's answers. Each line is rounded once from exact
# amounts, which is why the courier lines add up to 228.66 while ALL is 228.65.
EXPECTED = """\
courier,billed,unpaid
amara,52.28,7.69
bodhi,45.30,0.00
cleo,59.68,0.00
dario,71.40,0.00
ALL,228.65,7.69
payout,2026-03-28T00:00:00+00:00,137.49
payout,2026-03-29T06:00:00+01:00,83.48
"""

COURIER = '{"kind": "courier", "courier": "amara", "rate": "18.45"}'


class TestReport(unittest.TestCase):
    def run_cli(self, *argv):
        out, err = io.StringIO(), io.StringIO()
        code = cli.main(list(argv), out=out, err=err)
        return code, out.getvalue(), err.getvalue()

    def run_feed(self, *lines):
        with tempfile.TemporaryDirectory() as tmp:
            feed = Path(tmp) / "events.jsonl"
            feed.write_text("\n".join(lines) + "\n", encoding="utf-8")
            return self.run_cli(str(feed))

    def test_the_sample_weekend(self):
        code, out, err = self.run_cli(str(DATA / "events.jsonl"))
        self.assertEqual((code, err), (0, ""))
        self.assertEqual(out.splitlines(), EXPECTED.splitlines())

    def test_a_delivery_that_ends_before_it_starts_stops_the_report_with_its_line(self):
        bad = ('{"kind": "delivery", "id": "LK-1", "courier": "amara", '
               '"start": "2026-03-27T10:30:00+00:00", "end": "2026-03-27T10:00:00+00:00"}')
        code, out, err = self.run_feed(COURIER, "# Friday", bad)
        self.assertEqual(code, 2)
        self.assertIn("line 3", err)
        self.assertNotIn("Traceback", err)

    def test_an_unknown_courier_stops_the_report_with_its_line(self):
        bad = ('{"kind": "delivery", "id": "LK-1", "courier": "zara", '
               '"start": "2026-03-27T10:00:00+00:00", "end": "2026-03-27T10:30:00+00:00"}')
        code, out, err = self.run_feed(COURIER, bad)
        self.assertEqual(code, 2)
        self.assertIn("line 2", err)
        self.assertNotIn("Traceback", err)


if __name__ == "__main__":
    unittest.main()
