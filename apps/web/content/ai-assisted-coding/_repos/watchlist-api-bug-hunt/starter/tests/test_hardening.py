"""Part 4: one first test per item. Add your own as you go."""
import unittest

from tests.support import add, make_list, new_app, request, run, title_ids


class TestHardening(unittest.TestCase):
    def test_adding_the_same_title_twice_keeps_one(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            first = await add(app, list_id, 3104)
            second = await add(app, list_id, 3104)
            return first, second, await title_ids(app, list_id)

        first, second, ids = run(scenario)
        self.assertEqual((first["status"], second["status"]), (201, 200))
        self.assertFalse(second["body"]["added"])
        self.assertEqual(ids, [3104])

    def test_a_retried_remove_with_the_same_key_gets_the_same_answer(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            await add(app, list_id, 4447)
            retry = request("DELETE", f"/lists/{list_id}/items/3104", "maya", headers={"idempotency-key": "rm-41"})
            first = await app.handle(retry)
            second = await app.handle(retry)
            return first, second, await title_ids(app, list_id)

        first, second, ids = run(scenario)
        self.assertEqual((first["status"], second["status"]), (204, 204))
        self.assertEqual(ids, [4447])

    def test_search_every_field(self):
        async def scenario():
            return await new_app().handle(request("GET", "/titles/search", query={"q": "okafor", "field": "all"}))

        response = run(scenario)
        self.assertEqual(response["status"], 200)
        self.assertEqual([hit["id"] for hit in response["body"]["results"]],
                         [3209, 3117, 4482, 3360, 4447, 3226, 4402])


if __name__ == "__main__":
    unittest.main()
