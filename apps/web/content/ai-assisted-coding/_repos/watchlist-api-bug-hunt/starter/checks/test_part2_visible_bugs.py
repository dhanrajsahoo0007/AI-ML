"""Part 2: the four bugs the given tests point at, checked more closely than the given tests do."""
import unittest

from marquee.storage import MemoryStore
from checks.support import add, code_of, items, make_list, new_app, remove, request, run, title_ids, watch


class TestAForbiddenAddStops(unittest.TestCase):
    def test_a_forbidden_add_answers_403_once(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app, "maya")
            return await add(app, list_id, 4447, user="omar")

        response = run(scenario)
        self.assertEqual((response["status"], code_of(response)), (403, "forbidden"))

    def test_a_forbidden_add_changes_nothing(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app, "maya")
            await add(app, list_id, 3104)
            await add(app, list_id, 4447, user="omar")
            return await title_ids(app, list_id)

        self.assertEqual(run(scenario), [3104], "omar was refused, yet his title reached maya's list")


class TestTitleIdsFromThePath(unittest.TestCase):
    def test_remove_finds_a_title_by_its_number(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            for title_id in (4447, 3104, 3378):
                await add(app, list_id, title_id)
            removed = await remove(app, list_id, 3104)
            return removed, await title_ids(app, list_id)

        removed, ids = run(scenario)
        self.assertEqual(removed["status"], 204)
        self.assertEqual(ids, [4447, 3378])

    def test_mark_a_title_watched(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            await add(app, list_id, 4447)
            marked = await watch(app, list_id, 4447)
            return marked, await items(app, list_id)

        marked, stored = run(scenario)
        self.assertEqual(marked["status"], 200, marked)
        expected = [{"title_id": 3104, "watched": False}, {"title_id": 4447, "watched": True}]
        self.assertEqual(marked["body"]["items"], expected)
        self.assertEqual(stored, expected)

    def test_a_title_id_that_is_not_a_number_is_400(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            return [await watch(app, list_id, "abc"), await remove(app, list_id, "abc"),
                    await remove(app, list_id, "31o4")]

        for response in run(scenario):
            self.assertEqual((response["status"], code_of(response)), (400, "invalid_title_id"))


class TestSavesFinishBeforeTheAnswer(unittest.TestCase):
    def test_an_add_reaches_the_store(self):
        store = MemoryStore()

        async def scenario():
            app = new_app(store=store)
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            return await title_ids(new_app(store=store), list_id)

        self.assertEqual(run(scenario), [3104], "a second app on the same store does not see the add")

    def test_the_answer_comes_after_the_write(self):
        async def scenario():
            app = new_app(store=MemoryStore(load_ticks=0, save_ticks=5))
            list_id = await make_list(app)
            added = await add(app, list_id, 3104)
            return added, await title_ids(app, list_id)

        added, ids = run(scenario)
        self.assertEqual(added["status"], 201)
        self.assertEqual(ids, [3104], "the 201 went out before the store had the title")

    def test_a_busy_store_gets_one_retry(self):
        store = MemoryStore()

        async def scenario():
            app = new_app(store=store)
            list_id = await make_list(app)
            store.fail_saves(1, transient=True)
            added = await add(app, list_id, 3104)
            return added, await title_ids(app, list_id)

        added, ids = run(scenario)
        self.assertEqual(added["status"], 201)
        self.assertEqual(ids, [3104], "the store was busy once; the retry should have saved the title")

    def test_a_store_that_stays_busy_is_503_and_changes_nothing(self):
        store = MemoryStore()

        async def scenario():
            app = new_app(store=store)
            list_id = await make_list(app)
            store.fail_saves(2, transient=True)
            added = await add(app, list_id, 3104)
            return added, await title_ids(app, list_id)

        added, ids = run(scenario)
        self.assertEqual((added["status"], code_of(added)), (503, "storage_unavailable"))
        self.assertEqual(ids, [])

    def test_a_store_that_is_down_is_503_and_the_next_add_works(self):
        store = MemoryStore()

        async def scenario():
            app = new_app(store=store)
            list_id = await make_list(app)
            store.fail_saves(1, transient=False)
            failed = await add(app, list_id, 3104)
            during = await title_ids(app, list_id)
            later = await add(app, list_id, 3104)
            return failed, during, later, await title_ids(app, list_id)

        failed, during, later, after = run(scenario)
        self.assertEqual((failed["status"], code_of(failed)), (503, "storage_unavailable"))
        self.assertEqual(during, [])
        self.assertEqual(later["status"], 201)
        self.assertEqual(after, [3104])


class TestRemove(unittest.TestCase):
    def test_removing_a_title_that_is_not_on_the_list_is_404(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            return await remove(app, list_id, 4447), await title_ids(app, list_id)

        response, ids = run(scenario)
        self.assertEqual((response["status"], code_of(response)), (404, "not_in_list"))
        self.assertEqual(ids, [3104])

    def test_a_removal_reaches_the_store(self):
        store = MemoryStore()

        async def scenario():
            app = new_app(store=store)
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            await add(app, list_id, 4447)
            await remove(app, list_id, 3104)
            return await title_ids(new_app(store=store), list_id)

        self.assertEqual(run(scenario), [4447])

    def test_add_eight_then_remove_them_one_by_one(self):
        titles = [3104, 4210, 3117, 3209, 3218, 3226, 3307, 3341]
        order = [3209, 3104, 3341, 3218, 4210, 3307, 3117, 3226]

        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            for title_id in titles:
                await add(app, list_id, title_id)
            seen = []
            for title_id in order:
                response = await remove(app, list_id, title_id)
                seen.append((response["status"], await title_ids(app, list_id)))
            return seen

        left = list(titles)
        for title_id, (status, ids) in zip(order, run(scenario)):
            left.remove(title_id)
            self.assertEqual((status, ids), (204, left), f"after removing {title_id}")


if __name__ == "__main__":
    unittest.main()
