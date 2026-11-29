import unittest

from relay.events import MAX_PAYLOAD_BYTES, Event, parse, payload_size, validate


class TestValidate(unittest.TestCase):
    def test_good_event(self):
        self.assertIsNone(validate(Event("e1", "acct-1", 0, {"n": 1})))

    def test_reasons(self):
        self.assertEqual(validate(Event("", "k", 0)), "missing_id")
        self.assertEqual(validate(Event("e1", "", 0)), "missing_key")
        self.assertEqual(validate(Event("e1", "k" * 129, 0)), "key_too_long")
        self.assertEqual(validate(Event("e1", "k", -1)), "bad_seq")

    def test_payload_limit_is_inclusive(self):
        filler = "x" * (MAX_PAYLOAD_BYTES - len('{"f":""}'))
        self.assertEqual(payload_size({"f": filler}), MAX_PAYLOAD_BYTES)
        self.assertIsNone(validate(Event("e1", "k", 0, {"f": filler})))
        self.assertEqual(validate(Event("e1", "k", 0, {"f": filler + "x"})), "payload_too_large")


class TestParse(unittest.TestCase):
    def test_parse(self):
        e = parse('{"id": "e1", "key": "acct-1", "seq": 3, "payload": {"n": 1}}')
        self.assertEqual(e, Event("e1", "acct-1", 3, {"n": 1}))

    def test_rejects_non_objects(self):
        for raw in ("[]", "not json", '{"key": "k"}'):
            with self.assertRaises(ValueError):
                parse(raw)
