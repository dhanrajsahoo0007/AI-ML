"""Part 3: one test for each bug no given test pointed at. Both failed on the code as it was handed over."""
import unittest

from tests.support import add, make_list, new_app, request, run, title_ids


class TestRouteTable(unittest.TestCase):
    def test_clear_watched_reaches_its_own_handler(self):
        # The {title_id} route was added first, so it took "watched" as a title id and answered 204.
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            cleared = await app.handle(request("DELETE", f"/lists/{list_id}/items/watched", "maya"))
            return cleared, await title_ids(app, list_id)

        cleared, ids = run(scenario)
        self.assertEqual(cleared["status"], 200)
        self.assertEqual(cleared["body"]["removed"], 0)
        self.assertEqual(ids, [3104])


class TestRateLimitWithoutAToken(unittest.TestCase):
    def test_callers_without_a_token_are_limited_by_address(self):
        # rate_limit skipped every request without a member: every request to the public routes.
        async def scenario():
            app = new_app(rate_limit=2)
            search = request("GET", "/titles/search", query={"q": "tide"}, client="198.51.100.7")
            same_address = [await app.handle(search) for _ in range(3)]
            other_address = await app.handle(dict(search, client="198.51.100.8"))
            return same_address, other_address

        same_address, other_address = run(scenario)
        self.assertEqual([r["status"] for r in same_address], [200, 200, 429])
        self.assertEqual(other_address["status"], 200)


if __name__ == "__main__":
    unittest.main()
