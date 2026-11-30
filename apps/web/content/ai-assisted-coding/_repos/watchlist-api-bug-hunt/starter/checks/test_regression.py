"""Behaviour that already works in the code you were handed. It must still work after your fixes."""
import unittest

from marquee.clock import FakeClock
from checks.support import add, code_of, ids_of, make_list, new_app, request, run, search


class TestTokens(unittest.TestCase):
    def test_private_routes_need_a_token(self):
        calls = [("POST", "/lists", {"name": "x"}), ("GET", "/lists", None), ("GET", "/lists/l1", None),
                 ("POST", "/lists/l1/items", {"title_id": 3104}), ("PATCH", "/lists/l1/items/3104", {"watched": True}),
                 ("DELETE", "/lists/l1/items/3104", None), ("DELETE", "/lists/l1/items/watched", None)]

        async def scenario():
            app = new_app()
            await make_list(app)
            return [await app.handle(request(method, path, body=body)) for method, path, body in calls]

        for (method, path, _), response in zip(calls, run(scenario)):
            self.assertEqual((response["status"], code_of(response)), (401, "unauthorized"), f"{method} {path}")

    def test_a_bad_token_is_401_even_on_public_routes(self):
        async def scenario():
            app = new_app()
            return [await app.handle(request("GET", "/titles/search", query={"q": "tide"},
                                             headers={"authorization": value}))
                    for value in ("Bearer tk-nobody-0000", "Basic tk-maya-58c1", "tk-maya-58c1")]

        for response in run(scenario):
            self.assertEqual((response["status"], code_of(response)), (401, "unauthorized"))


class TestOwnership(unittest.TestCase):
    def test_only_the_owner_may_read_or_change_a_list(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app, "maya")
            calls = [("GET", f"/lists/{list_id}", None), ("PATCH", f"/lists/{list_id}/items/3104", {"watched": True}),
                     ("DELETE", f"/lists/{list_id}/items/3104", None), ("DELETE", f"/lists/{list_id}/items/watched", None)]
            answers = [await app.handle(request(method, path, "omar", body)) for method, path, body in calls]
            mine = await app.handle(request("GET", "/lists", "omar"))
            return answers, mine

        answers, mine = run(scenario)
        for response in answers:
            self.assertEqual((response["status"], code_of(response)), (403, "forbidden"))
        self.assertEqual(mine["body"], {"lists": []})

    def test_an_unknown_list_is_404(self):
        calls = [("GET", "/lists/l99", None), ("POST", "/lists/l99/items", {"title_id": 3104}),
                 ("PATCH", "/lists/l99/items/3104", {"watched": True}), ("DELETE", "/lists/l99/items/3104", None),
                 ("DELETE", "/lists/l99/items/watched", None)]

        async def scenario():
            app = new_app()
            return [await app.handle(request(method, path, "maya", body)) for method, path, body in calls]

        for (method, path, _), response in zip(calls, run(scenario)):
            self.assertEqual((response["status"], code_of(response)), (404, "list_not_found"), f"{method} {path}")

    def test_my_lists_are_mine_oldest_first(self):
        async def scenario():
            app = new_app()
            first = await make_list(app, "maya", "Rainy days")
            await make_list(app, "omar", "Omar's picks")
            second = await make_list(app, "maya", "  Late shows ")
            return first, second, await app.handle(request("GET", "/lists", "maya"))

        first, second, response = run(scenario)
        self.assertEqual(response["status"], 200)
        self.assertEqual(response["body"], {"lists": [{"id": first, "name": "Rainy days", "count": 0},
                                                      {"id": second, "name": "Late shows", "count": 0}]})


class TestRoutingAndBodies(unittest.TestCase):
    def test_unknown_paths_and_wrong_methods(self):
        async def scenario():
            app = new_app()
            return [await app.handle(request("GET", "/nope", "maya")),
                    await app.handle(request("PUT", "/lists/l1", "maya")),
                    await app.handle(request("GET", "/lists/l1/items", "maya"))]

        unknown, put, get_items = run(scenario)
        self.assertEqual((unknown["status"], code_of(unknown)), (404, "not_found"))
        self.assertEqual((put["status"], code_of(put)), (405, "method_not_allowed"))
        self.assertEqual((get_items["status"], code_of(get_items)), (405, "method_not_allowed"))

    def test_bodies_are_checked_before_any_handler_runs(self):
        bad_adds = [{"title_id": "3104"}, {"title_id": True}, {}, {"title_id": 3104, "note": "x"}, None, [3104]]
        bad_names = [{"name": "   "}, {"name": "x" * 61}, {"name": 5}]
        bad_marks = [{"watched": "yes"}, {"watched": 1}, {}]

        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            out = [await app.handle(request("POST", f"/lists/{list_id}/items", "maya", body)) for body in bad_adds]
            out += [await app.handle(request("POST", "/lists", "maya", body)) for body in bad_names]
            out += [await app.handle(request("PATCH", f"/lists/{list_id}/items/3104", "maya", body))
                    for body in bad_marks]
            return out

        for response in run(scenario):
            self.assertEqual((response["status"], code_of(response)), (400, "invalid_body"))


class TestCatalogue(unittest.TestCase):
    def test_search_is_partial_ignores_case_and_shows_published_titles_only(self):
        async def scenario():
            app = new_app()
            return [await search(app, "TIDE"), await search(app, "lantern"), await search(app, "reyes", "cast")]

        tide, lantern, reyes = run(scenario)
        self.assertEqual(ids_of(tide), [3104, 3117])
        self.assertEqual(ids_of(lantern), [3378, 3385])
        self.assertEqual(ids_of(reyes), [4423, 3385, 3218])
        self.assertEqual(tide["body"]["count"], 2)

    def test_search_breaks_ties_by_title_then_id(self):
        async def scenario():
            app = new_app()
            return await search(app, "salt"), await search(app, "night")

        salt, night = run(scenario)
        self.assertEqual(ids_of(salt), [3307, 4210])
        self.assertEqual(ids_of(night), [3209, 3226, 3218])

    def test_search_needs_q_and_a_known_field(self):
        async def scenario():
            app = new_app()
            return [await app.handle(request("GET", "/titles/search")), await search(app, "   "),
                    await search(app, "tide", "year")]

        for response in run(scenario):
            self.assertEqual((response["status"], code_of(response)), (400, "invalid_query"))

    def test_one_title_and_unpublished_titles(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            return [await app.handle(request("GET", "/titles/3341")), await app.handle(request("GET", "/titles/3391")),
                    await add(app, list_id, 3391), await app.handle(request("GET", "/titles/abc")),
                    await app.handle(request("GET", "/titles/３１０４"))]

        found, unpublished, added, letters, wide_digits = run(scenario)
        self.assertEqual(found["status"], 200)
        self.assertEqual(sorted(found["body"]), ["cast", "director", "id", "popularity", "title", "year"])
        self.assertEqual((unpublished["status"], code_of(unpublished)), (404, "unknown_title"))
        self.assertEqual((added["status"], code_of(added)), (404, "unknown_title"))
        self.assertEqual((letters["status"], code_of(letters)), (400, "invalid_title_id"))
        self.assertEqual((wide_digits["status"], code_of(wide_digits)), (400, "invalid_title_id"))


class TestMemberRateLimit(unittest.TestCase):
    def test_members_are_counted_one_by_one(self):
        async def scenario():
            app = new_app(rate_limit=3)
            maya = [await app.handle(request("GET", "/lists", "maya")) for _ in range(4)]
            omar = await app.handle(request("GET", "/lists", "omar"))
            return maya, omar

        maya, omar = run(scenario)
        self.assertEqual([r["status"] for r in maya], [200, 200, 200, 429])
        self.assertEqual(code_of(maya[-1]), "rate_limited")
        self.assertEqual(maya[-1]["body"]["error"]["retry_after"], 10.0)
        self.assertEqual(omar["status"], 200)

    def test_the_window_slides_and_refused_requests_do_not_count(self):
        clock = FakeClock(start=1000.0)
        steps = [(0.0, 200, None), (4.0, 200, None), (4.0, 200, None), (1.0, 429, 1.0), (0.5, 429, 0.5),
                 (0.5, 200, None), (0.0, 429, 4.0)]

        async def scenario():
            app = new_app(clock=clock, rate_limit=3)
            answers = []
            for advance_by, _, _ in steps:
                clock.advance(advance_by)
                answers.append(await app.handle(request("GET", "/lists", "maya")))
            return answers

        for (_, status, retry_after), response in zip(steps, run(scenario)):
            self.assertEqual(response["status"], status, response)
            if retry_after is not None:
                self.assertEqual(response["body"]["error"]["retry_after"], retry_after)


if __name__ == "__main__":
    unittest.main()
