import unittest

from relay.metrics import Metrics


class TestMetrics(unittest.TestCase):
    def test_counts(self):
        m = Metrics()
        m.incr("accepted")
        m.incr("accepted", 2)
        self.assertEqual(m.get("accepted"), 3)
        self.assertEqual(m.get("missing"), 0)

    def test_render(self):
        m = Metrics()
        m.incr("written", 5)
        m.incr("custom")
        self.assertEqual(
            m.render(),
            "relay_custom 1\n# HELP relay_written Events written to the store.\nrelay_written 5\n",
        )
        self.assertEqual(Metrics().render(), "")
