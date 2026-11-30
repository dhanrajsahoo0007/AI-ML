import unittest

from recon.unionfind import UnionFind


class TestUnionFind(unittest.TestCase):
    def test_a_chain_ends_up_in_one_set(self):
        sets = UnionFind("abcd")
        sets.union("a", "b")
        sets.union("b", "c")
        sets.union("c", "d")
        self.assertEqual(sets.groups(), [["a", "b", "c", "d"]])

    def test_union_reports_whether_it_joined_anything(self):
        sets = UnionFind("ab")
        self.assertTrue(sets.union("a", "b"))
        self.assertFalse(sets.union("b", "a"))

    def test_items_never_joined_stay_alone(self):
        sets = UnionFind(["x", "y", "z"])
        sets.union("x", "y")
        self.assertEqual(sets.groups(), [["x", "y"], ["z"]])
        self.assertEqual(sets.find("z"), "z")


if __name__ == "__main__":
    unittest.main()
