import unittest

from tests.support import add, make_list, new_app, request, run, title_ids


class TestLists(unittest.TestCase):
    def test_create_a_list_and_read_it_back(self):
        async def scenario():
            app = new_app()
            created = await app.handle(request("POST", "/lists", "maya", {"name": "  Sunday films "}))
            fetched = await app.handle(request("GET", f"/lists/{created['body']['id']}", "maya"))
            return created, fetched

        created, fetched = run(scenario)
        self.assertEqual(created["status"], 201)
        self.assertEqual(fetched["status"], 200)
        self.assertEqual(fetched["body"], {"id": created["body"]["id"], "name": "Sunday films", "owner": "maya",
                                           "items": []})

    def test_a_list_is_private_to_its_owner(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app, "maya")
            return await app.handle(request("GET", f"/lists/{list_id}", "omar"))

        response = run(scenario)
        self.assertEqual(response["status"], 403)
        self.assertEqual(response["body"]["error"]["code"], "forbidden")

    def test_a_request_without_a_token_is_refused(self):
        async def scenario():
            return await new_app().handle(request("POST", "/lists", body={"name": "No token"}))

        response = run(scenario)
        self.assertEqual(response["status"], 401)
        self.assertEqual(response["body"]["error"]["code"], "unauthorized")


class TestItems(unittest.TestCase):
    def test_an_added_title_shows_up_in_the_list(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            added = await add(app, list_id, 3104)
            return added, await title_ids(app, list_id)

        added, ids = run(scenario)
        self.assertEqual(added["status"], 201)
        self.assertEqual(ids, [3104])

    def test_adding_an_unknown_title_is_404(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            return await add(app, list_id, 9999)

        response = run(scenario)
        self.assertEqual(response["status"], 404)
        self.assertEqual(response["body"]["error"]["code"], "unknown_title")

    def test_cannot_add_to_someone_elses_list(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app, "maya")
            return await add(app, list_id, 3104, user="omar")

        response = run(scenario)
        self.assertEqual(response["status"], 403)
        self.assertEqual(response["body"]["error"]["code"], "forbidden")

    def test_remove_a_title(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            await add(app, list_id, 4447)
            removed = await app.handle(request("DELETE", f"/lists/{list_id}/items/3104", "maya"))
            return removed, await title_ids(app, list_id)

        removed, ids = run(scenario)
        self.assertEqual(removed["status"], 204)
        self.assertEqual(ids, [4447])


class TestTitles(unittest.TestCase):
    def test_search_by_title_ignores_case(self):
        async def scenario():
            return await new_app().handle(request("GET", "/titles/search", query={"q": "NIGHT"}))

        response = run(scenario)
        self.assertEqual(response["status"], 200)
        self.assertEqual([hit["id"] for hit in response["body"]["results"]], [3209, 3226, 3218])

    def test_get_one_title(self):
        async def scenario():
            return await new_app().handle(request("GET", "/titles/4423"))

        response = run(scenario)
        self.assertEqual(response["status"], 200)
        self.assertEqual(response["body"]["title"], "The Weight of Rivers")


class TestRateLimit(unittest.TestCase):
    def test_a_signed_in_member_is_limited(self):
        async def scenario():
            app = new_app(rate_limit=3)
            return [await app.handle(request("GET", "/lists", "maya")) for _ in range(4)]

        responses = run(scenario)
        self.assertEqual([r["status"] for r in responses], [200, 200, 200, 429])
        self.assertEqual(responses[-1]["body"]["error"]["code"], "rate_limited")


if __name__ == "__main__":
    unittest.main()
