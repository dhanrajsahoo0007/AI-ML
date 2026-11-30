"""The fakes stand for systems Larkhaven does not own: the email provider and the job queue. Their contracts are
fixed. These checks fail if a change to a fake makes the round easier than production would be."""
import unittest

from larklib.clock import FakeClock
from larklib.errors import AddressRejected, ProviderTimeout, ProviderUnavailable, WorkerCrash
from larklib.jobs import JobQueue
from larklib.provider import FakeEmailProvider
from checks.support import MINUTE, T0


class TestProviderContract(unittest.TestCase):
    def setUp(self):
        self.provider = FakeEmailProvider(FakeClock(T0))

    def send(self, to="a@example.net", reference="r-1"):
        return self.provider.send(to, "subject", "body", reference=reference, tags={"kind": "due_soon", "ref": "l-1"})

    def test_the_same_reference_twice_is_two_emails(self):
        first, second = self.send(), self.send()
        self.assertNotEqual(first, second)
        self.assertEqual(len(self.provider.sent), 2)
        self.assertEqual(self.provider.find("r-1"), first)
        self.assertIsNone(self.provider.find("r-2"))

    def test_a_timeout_or_a_crash_after_acceptance_still_sent_the_email(self):
        self.provider.timeout_next(1, accepted=True)
        with self.assertRaises(ProviderTimeout):
            self.send(reference="r-1")
        self.provider.crash_after_accept(1)
        with self.assertRaises(WorkerCrash):
            self.send(reference="r-2")
        self.assertEqual([m.reference for m in self.provider.sent], ["r-1", "r-2"])

    def test_unavailable_and_rejected_send_nothing(self):
        self.provider.fail_next(1)
        with self.assertRaises(ProviderUnavailable):
            self.send()
        self.provider.reject("b@example.net")
        with self.assertRaises(AddressRejected):
            self.send(to="b@example.net")
        self.assertEqual((self.provider.sent, self.provider.calls), ([], 2))

    def test_a_callback_can_arrive_twice(self):
        self.provider.duplicate_callbacks = True
        message_id = self.send()
        events = self.provider.pop_events()
        self.assertEqual([(e.type, e.message_id, e.reference) for e in events], [("delivered", message_id, "r-1")] * 2)
        self.assertEqual(self.provider.pop_events(), [])


class TestQueueContract(unittest.TestCase):
    def setUp(self):
        self.clock = FakeClock(T0)
        self.queue = JobQueue(self.clock)

    def test_a_retry_is_a_new_job_with_a_new_id(self):
        first = self.queue.enqueue("due_soon", {"loan_id": "l-1"}, T0)
        leased = self.queue.lease_next()
        self.assertEqual(leased.id, first.id)
        again = self.queue.retry(leased, MINUTE, "the provider timed out")
        self.assertNotEqual(again.id, first.id)
        self.assertEqual((again.attempt, again.payload), (2, {"loan_id": "l-1"}))
        self.assertIsNone(self.queue.lease_next())
        self.clock.advance(MINUTE)
        self.assertEqual(self.queue.lease_next().id, again.id)

    def test_a_dead_workers_job_comes_back_as_a_new_attempt(self):
        job = self.queue.enqueue("due_soon", {}, T0)
        self.queue.lease_next()  # the worker dies holding it
        self.queue.release_leases()
        back = self.queue.lease_next()
        self.assertNotEqual(back.id, job.id)
        self.assertEqual(back.attempt, 2)

    def test_the_crash_switches_and_worker_crash_itself(self):
        self.assertFalse(issubclass(WorkerCrash, Exception), "WorkerCrash must get past `except Exception`")
        self.queue.crash_on_enqueue(1)
        with self.assertRaises(WorkerCrash):
            self.queue.enqueue("due_soon", {}, T0)
        self.queue.enqueue("due_soon", {}, T0)
        self.queue.crash_before_ack(1)
        with self.assertRaises(WorkerCrash):
            self.queue.ack(self.queue.lease_next())


if __name__ == "__main__":
    unittest.main()
