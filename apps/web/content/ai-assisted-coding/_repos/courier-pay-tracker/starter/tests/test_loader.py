import io
import unittest
from collections import Counter
from pathlib import Path

from courierpay import cli
from courierpay.loader import DataError, load_events, read_events

DATA = Path(__file__).resolve().parent.parent / "data"


class TestEventsFile(unittest.TestCase):
    def test_sample_feed_loads(self):
        kinds = Counter(type(e).__name__ for e in load_events(DATA / "events.jsonl"))
        self.assertEqual(kinds, {"CourierAdded": 4, "DeliveryDone": 21, "RateChanged": 2, "PayoutRun": 2})

    def test_a_bad_line_is_reported_with_its_number(self):
        lines = ['{"kind": "courier", "courier": "amara", "rate": "18.45"}', "", '{"kind": "bonus"}']
        with self.assertRaises(DataError) as cm:
            read_events(lines)
        self.assertEqual(cm.exception.line, 3)

    def test_check_mode_summarises_the_feed_without_a_tracker(self):
        out = io.StringIO()
        self.assertEqual(cli.main(["--check", str(DATA / "events.jsonl")], out=out), 0)
        self.assertEqual(out.getvalue().strip(), "ok: 4 couriers, 21 deliveries, 2 rate changes, 2 payout runs; "
                         "2026-03-27T09:05:00+00:00 to 2026-03-29T09:25:00+01:00")


if __name__ == "__main__":
    unittest.main()
