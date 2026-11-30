import unittest

from courierpay.loader import DataError, read_events

COURIER = '{"kind": "courier", "courier": "amara", "rate": "18.45"}'


def delivery(start: str, end: str, delivery_id: str = "LK-1") -> str:
    return (f'{{"kind": "delivery", "id": "{delivery_id}", "courier": "amara", '
            f'"start": "{start}", "end": "{end}"}}')


class TestReadEvents(unittest.TestCase):
    def assert_refused_at(self, lines, line):
        with self.assertRaises(DataError) as cm:
            read_events(lines)
        self.assertEqual(cm.exception.line, line)
        self.assertIn(f"line {line}", str(cm.exception))

    def test_a_delivery_that_ends_before_it_starts_is_refused_with_its_line(self):
        bad = delivery("2026-03-27T10:30:00+00:00", "2026-03-27T10:00:00+00:00")
        self.assert_refused_at([COURIER, "# Friday", bad], 3)

    def test_a_delivery_that_ends_when_it_starts_is_accepted(self):
        events = read_events([COURIER, delivery("2026-03-27T10:30:00+00:00", "2026-03-27T10:30:00+00:00")])
        self.assertEqual(len(events), 2)

    def test_a_time_without_an_offset_is_refused_with_its_line(self):
        self.assert_refused_at([COURIER, "", delivery("2026-03-27T10:00:00", "2026-03-27T10:30:00")], 3)

    def test_line_numbers_count_blank_and_comment_lines(self):
        self.assert_refused_at(["# feed", "", COURIER, "", '{"kind": "payout"}'], 5)


if __name__ == "__main__":
    unittest.main()
