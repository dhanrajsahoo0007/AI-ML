import random
import unittest

from recon.unionfind import UnionFind


class TestUnionFind(unittest.TestCase):
    def test_joining_two_pairs_keeps_all_four_together(self):
        sets = UnionFind("abcd")
        sets.union("a", "b")
        sets.union("c", "d")
        sets.union("a", "c")
        self.assertEqual(sets.groups(), [["a", "b", "c", "d"]])
        self.assertEqual(len({sets.find(x) for x in "abcd"}), 1)

    def test_joining_through_members_that_are_not_roots(self):
        sets = UnionFind(range(8))
        for a, b in [(0, 1), (2, 3), (4, 5), (6, 7), (1, 3), (5, 7), (0, 6)]:
            sets.union(a, b)
        self.assertEqual(sets.groups(), [list(range(8))])

    def test_union_of_an_existing_set_changes_nothing(self):
        sets = UnionFind("abc")
        self.assertTrue(sets.union("a", "b"))
        self.assertFalse(sets.union("a", "b"))
        self.assertFalse(sets.union("b", "a"))
        self.assertEqual(sets.groups(), [["a", "b"], ["c"]])

    def test_random_unions_match_a_simple_model(self):
        rng = random.Random(7)
        for trial in range(40):
            n = rng.randint(2, 30)
            sets, model = UnionFind(range(n)), {i: {i} for i in range(n)}
            for _ in range(rng.randint(1, 2 * n)):
                a, b = rng.randrange(n), rng.randrange(n)
                joined = sets.union(a, b)
                self.assertEqual(joined, model[a] is not model[b], f"trial {trial}: union({a}, {b})")
                if joined:
                    merged = model[a] | model[b]
                    for item in merged:
                        model[item] = merged
            want = sorted(sorted(s) for s in {id(s): s for s in model.values()}.values())
            self.assertEqual(sets.groups(), want, f"trial {trial}")


if __name__ == "__main__":
    unittest.main()
