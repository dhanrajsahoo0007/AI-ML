import json
import unittest

from relay.clock import FakeClock
from relay.service import Service
from relay.store import MemoryStore


def body(i, key="acct-1", **extra):
    return json.dumps({"id": f"e{i}", "key": key, "seq": i, **extra})


class TestService(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock()
        self.svc = Service(MemoryStore(self.clock), clock=self.clock)

    def test_accepts_good_events(self):
        self.assertEqual(self.svc.handle(body(1)), 202)

    def test_bad_json_is_400(self):
        self.assertEqual(self.svc.handle("{"), 400)
        self.assertEqual(self.svc.metrics.get("bad_request"), 1)

    def test_invalid_event_is_400(self):
        self.assertEqual(self.svc.handle(body(1, key="")), 400)

    def test_503_after_shutdown(self):
        self.svc.shutdown()
        self.assertEqual(self.svc.handle(body(1)), 503)

    def test_health(self):
        h = self.svc.health()
        self.assertIn("processor", h)
        self.assertFalse(h["stopping"])
