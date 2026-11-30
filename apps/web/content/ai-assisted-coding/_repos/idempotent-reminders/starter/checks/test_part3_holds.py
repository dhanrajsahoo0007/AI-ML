"""Part 3: returned copies go to the people waiting, first come first served; offers run out and move on."""
import threading
import unittest
from datetime import timedelta

from larklib.errors import CirculationError
from checks.support import MINUTE, OFFER, World, queue_for

BARRIER_WAIT_S = 0.2
THREAD_LIMIT_S = 5.0


class TestOffers(unittest.TestCase):
    def test_a_returned_copy_goes_to_the_first_holder(self):
        w = World()
        holds = queue_for(w, "engines", ["engines-1"], ["kai", "lena", "omar"])
        returned = w.clock.now()
        w.return_copy("engines-1")
        w.run()
        first = w.hold(holds[0])
        self.assertEqual((first.status, first.copy_id), ("offered", "engines-1"))
        self.assertEqual(first.expires_at, returned + OFFER)
        self.assertEqual([w.hold(h).status for h in holds[1:]], ["waiting", "waiting"])
        [email] = w.emails("hold_ready", holds[0])
        self.assertEqual(email.to, "kai@example.net")
        self.assertEqual(w.emails("hold_ready", holds[1]) + w.emails("hold_ready", holds[2]), [])

    def test_paused_and_blocked_holders_keep_their_place_but_are_skipped(self):
        w = World()
        vik, kai, omar, lena = queue_for(w, "orchard", ["orchard-1", "orchard-2"], ["vik", "kai", "omar", "lena"])
        w.pause_hold(kai, w.clock.now() + timedelta(hours=1))
        w.return_copy("orchard-1")
        w.run()
        self.assertEqual(w.hold(omar).status, "offered", "Omar is first eligible: Vik is blocked, Kai is paused")
        self.assertEqual([w.hold(h).status for h in (vik, kai, lena)], ["waiting", "waiting", "waiting"])
        w.clock.advance(hours=2)  # Kai's pause is over
        w.return_copy("orchard-2")
        w.run()
        self.assertEqual(w.hold(kai).status, "offered", "Kai kept his place ahead of Lena")
        self.assertEqual([w.hold(vik).status, w.hold(lena).status], ["waiting", "waiting"])

    def test_copies_back_one_after_another_go_to_the_first_holders_in_order(self):
        w = World()
        holds = queue_for(w, "tides", ["tides-1", "tides-2", "tides-3"], ["kai", "lena", "omar", "rua"])
        w.return_copy("tides-2")
        w.clock.advance(MINUTE)
        w.return_copy("tides-3")
        w.run()
        self.assertEqual([w.hold(h).status for h in holds], ["offered", "offered", "waiting", "waiting"])
        self.assertEqual([w.hold(h).copy_id for h in holds[:2]], ["tides-2", "tides-3"])
        self.assertEqual([len(w.emails("hold_ready", h)) for h in holds], [1, 1, 0, 0])

    def test_an_offer_lasts_48_hours_then_passes_on(self):
        w = World()
        first, second = queue_for(w, "engines", ["engines-1"], ["kai", "lena"])
        returned = w.clock.now()
        w.return_copy("engines-1")
        w.run()
        w.at(returned + OFFER - MINUTE)
        self.assertEqual(w.hold(first).status, "offered")
        self.assertEqual(w.emails("hold_ready", second), [])
        w.at(returned + OFFER)
        self.assertEqual(w.hold(first).status, "expired")
        moved = w.hold(second)
        self.assertEqual((moved.status, moved.copy_id), ("offered", "engines-1"))
        self.assertEqual(moved.expires_at, returned + 2 * OFFER)
        self.assertEqual(len(w.emails("hold_ready", second)), 1)
        with self.assertRaises(CirculationError):
            w.checkout("kai", "engines-1")

    def test_the_holder_collects_by_checking_the_copy_out(self):
        w = World()
        first, second = queue_for(w, "engines", ["engines-1"], ["kai", "lena"])
        returned = w.clock.now()
        w.return_copy("engines-1")
        w.run()
        w.at(returned + OFFER - timedelta(hours=1))
        loan = w.checkout("kai", "engines-1")
        self.assertEqual(w.hold(first).status, "fulfilled")
        w.at(returned + OFFER + MINUTE)
        self.assertEqual(w.hold(second).status, "waiting")
        self.assertEqual(w.emails("hold_ready", second), [])
        self.assertEqual([x.id for x in w.loans("kai")], [loan.id])

    def test_nobody_else_can_take_a_copy_that_is_set_aside(self):
        w = World()
        queue_for(w, "engines", ["engines-1"], ["kai", "lena"])
        w.return_copy("engines-1")
        w.run()
        for patron_id in ("lena", "omar"):
            with self.assertRaises(CirculationError, msg=patron_id):
                w.checkout(patron_id, "engines-1")

    def test_cancelling_an_offered_hold_passes_the_copy_on_at_once(self):
        w = World()
        first, second = queue_for(w, "engines", ["engines-1"], ["kai", "lena"])
        w.return_copy("engines-1")
        w.run()
        w.clock.advance(hours=2)
        w.cancel_hold(first)
        w.run()
        self.assertEqual(w.hold(first).status, "cancelled")
        self.assertEqual(w.hold(second).status, "offered")
        self.assertEqual(len(w.emails("hold_ready", second)), 1)

    def test_with_nobody_waiting_the_copy_goes_back_on_the_shelf(self):
        w = World()
        w.checkout("sol", "engines-1")
        w.return_copy("engines-1")
        w.run()
        w.checkout("kai", "engines-1")
        self.assertEqual(w.emails("hold_ready"), [])


class TestTwoCounters(unittest.TestCase):
    def test_two_returns_at_the_same_moment_offer_two_different_holders(self):
        w = World()
        holds = queue_for(w, "tides", ["tides-1", "tides-2", "tides-3"], ["kai", "lena", "omar"])
        barrier = threading.Barrier(2)
        errors = []

        def line_up(table):
            # Both returns have read the queue before either goes on. A design that makes the second
            # return wait for the first never reaches the barrier twice; the wait then times out and both
            # carry on, one after the other.
            if table == "holds":
                try:
                    barrier.wait(timeout=BARRIER_WAIT_S)
                except threading.BrokenBarrierError:
                    pass

        def give_back(copy_id):
            try:
                w.app.return_copy(copy_id)
            except BaseException as exc:  # reported below, on the test thread
                errors.append(exc)

        threads = [threading.Thread(target=give_back, args=(c,), daemon=True) for c in ("tides-1", "tides-2")]
        w.app.store.read_hook = line_up
        try:
            for thread in threads:
                thread.start()
            for thread in threads:
                thread.join(THREAD_LIMIT_S)
        finally:
            w.app.store.read_hook = None
        stuck = f"a return did not finish within {THREAD_LIMIT_S:.0f} s: a deadlock?"
        self.assertFalse(any(t.is_alive() for t in threads), stuck)
        self.assertEqual(errors, [])
        w.run()
        offered = [h for h in holds if w.hold(h).status == "offered"]
        self.assertEqual(offered, holds[:2], "two returns at once must reach the first two holders, one copy each")
        self.assertEqual({w.hold(h).copy_id for h in offered}, {"tides-1", "tides-2"})
        self.assertEqual([len(w.emails("hold_ready", h)) for h in holds], [1, 1, 0])


class TestUndeliverable(unittest.TestCase):
    def test_a_holder_with_no_email_on_file_does_not_hold_up_the_queue(self):
        w = World()
        uma, kai = queue_for(w, "engines", ["engines-1"], ["uma", "kai"])
        returned = w.clock.now()
        w.return_copy("engines-1")
        w.drive(returned + timedelta(hours=1))
        self.assertEqual(w.hold(uma).status, "offered")
        self.assertEqual(len(w.records("hold_ready", uma, statuses=("undeliverable",))), 1)
        w.at(returned + OFFER)
        self.assertEqual(w.hold(kai).status, "offered")
        self.assertEqual(len(w.emails("hold_ready", kai)), 1)

    def test_a_rejected_address_is_not_retried_and_does_not_stop_other_notices(self):
        w = World()
        w.provider.reject("kai@example.net")
        kai, lena = queue_for(w, "engines", ["engines-1"], ["kai", "lena"])
        [omar] = queue_for(w, "bridges", ["bridges-1", "bridges-2"], ["omar"])
        returned = w.clock.now()
        w.return_copy("engines-1")
        w.return_copy("bridges-1")
        w.run()
        self.assertEqual(len(w.emails("hold_ready", omar)), 1, "one bad address stopped another patron's notice")
        w.drive(returned + timedelta(hours=1))
        self.assertEqual(w.provider.calls, 2, "a rejected address was tried again")
        self.assertEqual(len(w.records("hold_ready", kai, statuses=("undeliverable",))), 1)
        w.at(returned + OFFER)
        self.assertEqual(w.hold(lena).status, "offered")
        self.assertEqual(len(w.emails("hold_ready", lena)), 1)

    def test_a_bounced_notice_changes_nothing_about_the_offer(self):
        w = World()
        w.provider.bounce("kai@example.net")
        kai, lena = queue_for(w, "engines", ["engines-1"], ["kai", "lena"])
        returned = w.clock.now()
        w.return_copy("engines-1")
        w.run()
        w.flush_callbacks()
        self.assertEqual(len(w.records("hold_ready", kai, statuses=("bounced",))), 1)
        w.at(returned + OFFER - MINUTE)
        self.assertEqual(w.hold(kai).status, "offered")
        w.at(returned + OFFER)
        self.assertEqual(w.hold(lena).status, "offered")

    def test_a_return_works_while_the_provider_is_down(self):
        w = World()
        kai, _ = queue_for(w, "engines", ["engines-1"], ["kai", "lena"])
        w.provider.fail_next(2)
        returned = w.clock.now()
        w.return_copy("engines-1")
        w.drive(returned + timedelta(hours=1))
        self.assertEqual(w.hold(kai).status, "offered")
        self.assertEqual(len(w.emails("hold_ready", kai)), 1)


if __name__ == "__main__":
    unittest.main()
