"""Part 4: idempotent add, remove that is safe to repeat, concurrent writes to one list, and field=all search.

The concurrency checks start real coroutines together on a store that takes several event-loop turns per call,
so requests interleave. Any design that keeps every write passes; each scenario has a time limit.
"""
import asyncio
import unittest

from marquee.storage import MemoryStore
from checks.support import add, code_of, ids_of, make_list, new_app, remove, run, search, title_ids


class TestAddIsIdempotent(unittest.TestCase):
    def test_adding_a_title_twice_keeps_one_entry(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            first = await add(app, list_id, 3104)
            second = await add(app, list_id, 3104)
            return first, second, await title_ids(app, list_id)

        first, second, ids = run(scenario)
        self.assertEqual((first["status"], first["body"]["added"]), (201, True))
        self.assertEqual((second["status"], second["body"]["added"]), (200, False))
        self.assertEqual([item["title_id"] for item in second["body"]["list"]["items"]], [3104])
        self.assertEqual(ids, [3104])

    def test_a_replayed_add_gets_the_first_answer_and_does_not_run_again(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            await add(app, list_id, 4447)
            first = await add(app, list_id, 3104, key="add-7f3")
            await remove(app, list_id, 3104)
            replay = await add(app, list_id, 3104, key="add-7f3")
            return first, replay, await title_ids(app, list_id)

        first, replay, ids = run(scenario)
        self.assertEqual(first["status"], 201)
        self.assertEqual(replay, first)
        self.assertEqual(ids, [4447], "the replay must not add the title a second time")


class TestRemoveIsSafeToRepeat(unittest.TestCase):
    def test_a_replayed_remove_gets_204_and_changes_nothing(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            await add(app, list_id, 4447)
            first = await remove(app, list_id, 3104, key="rm-2c9")
            await add(app, list_id, 3104)
            replay = await remove(app, list_id, 3104, key="rm-2c9")
            return first, replay, await title_ids(app, list_id)

        first, replay, ids = run(scenario)
        self.assertEqual((first["status"], replay["status"]), (204, 204))
        self.assertEqual(ids, [4447, 3104], "the replay must not remove the title that was added again")

    def test_a_repeated_remove_without_a_key_is_404(self):
        async def scenario():
            app = new_app()
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            return await remove(app, list_id, 3104), await remove(app, list_id, 3104)

        first, second = run(scenario)
        self.assertEqual(first["status"], 204)
        self.assertEqual((second["status"], code_of(second)), (404, "not_in_list"))

    def test_keys_belong_to_one_member(self):
        async def scenario():
            app = new_app()
            mayas = await make_list(app, "maya")
            omars = await make_list(app, "omar", "Omar's picks")
            await add(app, mayas, 3104, user="maya", key="k-001")
            answer = await add(app, omars, 4447, user="omar", key="k-001")
            return omars, answer, await title_ids(app, omars, user="omar")

        omars, answer, ids = run(scenario)
        self.assertEqual(answer["status"], 201)
        self.assertEqual(answer["body"]["list"]["id"], omars, "omar got maya's remembered answer")
        self.assertEqual(ids, [4447])

    def test_an_answer_of_500_or_more_is_not_remembered(self):
        store = MemoryStore()

        async def scenario():
            app = new_app(store=store)
            list_id = await make_list(app)
            store.fail_saves(1, transient=False)
            failed = await add(app, list_id, 3104, key="k-503")
            retried = await add(app, list_id, 3104, key="k-503")
            return failed, retried, await title_ids(app, list_id)

        failed, retried, ids = run(scenario)
        self.assertEqual(failed["status"], 503)
        self.assertEqual(retried["status"], 201, "a retry after a 503 must run again")
        self.assertEqual(ids, [3104])


def slow_store():
    return MemoryStore(load_ticks=2, save_ticks=3)


class TestConcurrentWritesToOneList(unittest.TestCase):
    def test_concurrent_adds_of_different_titles_all_land(self):
        titles = [3104, 4447, 3378, 4423, 3341, 4431]

        async def scenario():
            app = new_app(store=slow_store())
            list_id = await make_list(app)
            answers = await asyncio.gather(*(add(app, list_id, title_id) for title_id in titles))
            return answers, await title_ids(app, list_id)

        answers, ids = run(scenario)
        self.assertEqual([a["status"] for a in answers], [201] * len(titles))
        self.assertEqual(sorted(ids), sorted(titles), "some adds were lost")
        self.assertEqual(len(ids), len(titles))

    def test_concurrent_adds_of_one_title_add_it_once(self):
        async def scenario():
            app = new_app(store=slow_store())
            list_id = await make_list(app)
            answers = await asyncio.gather(*(add(app, list_id, 3104) for _ in range(4)))
            return answers, await title_ids(app, list_id)

        answers, ids = run(scenario)
        self.assertEqual(sorted(a["status"] for a in answers), [200, 200, 200, 201])
        self.assertEqual(ids, [3104])

    def test_a_concurrent_add_and_remove_both_apply(self):
        async def scenario():
            app = new_app(store=slow_store())
            list_id = await make_list(app)
            await add(app, list_id, 3104)
            answers = await asyncio.gather(add(app, list_id, 4447), remove(app, list_id, 3104))
            return answers, await title_ids(app, list_id)

        (added, removed), ids = run(scenario)
        self.assertEqual((added["status"], removed["status"]), (201, 204))
        self.assertEqual(ids, [4447])

    def test_a_failed_save_does_not_block_the_list(self):
        store = slow_store()
        titles = [3104, 4447]

        async def scenario():
            app = new_app(store=store)
            list_id = await make_list(app)
            store.fail_saves(1, transient=False)
            answers = await asyncio.gather(*(add(app, list_id, title_id) for title_id in titles))
            after = await add(app, list_id, 3378)
            return answers, after, await title_ids(app, list_id)

        answers, after, ids = run(scenario)
        self.assertEqual(sorted(a["status"] for a in answers), [201, 503])
        landed = [title_id for title_id, a in zip(titles, answers) if a["status"] == 201]
        self.assertEqual(after["status"], 201)
        self.assertEqual(ids, landed + [3378])


class TestSearchEveryField(unittest.TestCase):
    def test_all_matches_title_cast_or_director(self):
        async def scenario():
            app = new_app()
            return await search(app, "okafor", "all"), await search(app, "ORCHARD", "all")

        okafor, orchard = run(scenario)
        self.assertEqual(ids_of(okafor), [3209, 3117, 4482, 3360, 4447, 3226, 4402])
        self.assertEqual(ids_of(orchard), [3341, 4402])

    def test_all_keeps_unpublished_titles_out(self):
        async def scenario():
            app = new_app()
            return await search(app, "marlow", "all"), await search(app, "marlow", "cast")

        every, cast = run(scenario)
        self.assertEqual(ids_of(every), [3104, 4447, 4458, 4210, 4479],
                         "3125 (cast) and 3391 (director) are not published and must never appear")
        self.assertEqual(ids_of(cast), [3104, 4447, 4210, 4479])

    def test_all_sorts_like_the_other_fields(self):
        async def scenario():
            app = new_app()
            return await search(app, "salt", "all"), await search(app, "night", "all")

        salt, night = run(scenario)
        self.assertEqual(ids_of(salt), [3307, 4210])
        self.assertEqual(ids_of(night), [3209, 3226, 3218])


if __name__ == "__main__":
    unittest.main()
