"""Part 3: the two bugs no given test points at. One is in the route table, one in the middleware."""
import unittest

from marquee.clock import FakeClock
from checks.support import add, code_of, make_list, new_app, request, run, search, title_ids, watch


def clear_watched(list_id, user="maya"):
    return request("DELETE", f"/lists/{list_id}/items/watched", user)


class TestClearWatchedIsReachable(unittest.TestCase):
    def test_clear_watched_removes_only_watched_titles(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            for title_id in (3104, 4447, 3378, 4423):
                await add(app, list_id, title_id)
            await watch(app, list_id, 4447)
            await watch(app, list_id, 4423)
            cleared = await app.handle(clear_watched(list_id))
            return cleared, await title_ids(app, list_id)

        cleared, ids = run(scenario)
        self.assertEqual(cleared["status"], 200, cleared)
        self.assertEqual(cleared["body"]["removed"], 2)
        self.assertEqual([item["title_id"] for item in cleared["body"]["list"]["items"]], [3104, 3378])
        self.assertEqual(ids, [3104, 3378])

    def test_clear_watched_with_nothing_watched_removes_nothing(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            cleared = await app.handle(clear_watched(list_id))
            return cleared, await title_ids(app, list_id)

        cleared, ids = run(scenario)
        self.assertEqual(cleared["status"], 200, cleared)
        self.assertEqual(cleared["body"]["removed"], 0)
        self.assertEqual(ids, [3104])


class TestCallersWithoutATokenAreLimited(unittest.TestCase):
    def test_anonymous_search_is_limited_per_client(self):
        async def scenario():
            app = new_app(rate_limit=3)
            first = [await search(app, "tide", client="198.51.100.7") for _ in range(4)]
            other = await search(app, "tide", client="198.51.100.8")
            return first, other

        first, other = run(scenario)
        self.assertEqual([r["status"] for r in first], [200, 200, 200, 429])
        self.assertEqual(code_of(first[-1]), "rate_limited")
        self.assertEqual(first[-1]["body"]["error"]["retry_after"], 10.0)
        self.assertEqual(other["status"], 200, "a second client must have its own allowance")

    def test_anonymous_title_reads_are_limited_too(self):
        async def scenario():
            app = new_app(rate_limit=3)
            return [await app.handle(request("GET", "/titles/3104", client="198.51.100.7")) for _ in range(4)]

        self.assertEqual([r["status"] for r in run(scenario)], [200, 200, 200, 429])

    def test_an_anonymous_window_slides_with_the_clock(self):
        clock = FakeClock(start=500.0)

        async def scenario():
            app = new_app(clock=clock, rate_limit=2)
            out = [await search(app, "salt", client="198.51.100.7")]
            clock.advance(6.0)
            out.append(await search(app, "salt", client="198.51.100.7"))
            clock.advance(1.0)
            out.append(await search(app, "salt", client="198.51.100.7"))
            clock.advance(3.0)
            out.append(await search(app, "salt", client="198.51.100.7"))
            return out

        answers = run(scenario)
        self.assertEqual([r["status"] for r in answers], [200, 200, 429, 200])
        self.assertEqual(answers[2]["body"]["error"]["retry_after"], 3.0)

    def test_members_and_anonymous_callers_are_counted_apart(self):
        async def scenario():
            app = new_app(rate_limit=2)
            anonymous = [await search(app, "tide", client="198.51.100.7") for _ in range(2)]
            member = await app.handle(request("GET", "/lists", "maya", client="198.51.100.7"))
            anonymous.append(await search(app, "tide", client="198.51.100.7"))
            return anonymous, member

        anonymous, member = run(scenario)
        self.assertEqual(member["status"], 200, "maya is counted by member, not by her address")
        self.assertEqual([r["status"] for r in anonymous], [200, 200, 429])


if __name__ == "__main__":
    unittest.main()
