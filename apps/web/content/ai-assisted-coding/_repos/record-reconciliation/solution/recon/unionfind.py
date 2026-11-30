"""Disjoint sets (union-find) over hashable items.

find() uses path halving and union() joins by size, so a long run of unions stays close to linear. Tested and in
use by the billing team's dedupe job since March.
"""
from __future__ import annotations


class UnionFind:
    def __init__(self, items=()):
        self._parent = {}
        self._size = {}
        for item in items:
            self.add(item)

    def add(self, item) -> None:
        if item not in self._parent:
            self._parent[item] = item
            self._size[item] = 1

    def __contains__(self, item) -> bool:
        return item in self._parent

    def find(self, item):
        """The representative of item's set. Adds item as a set of one if it is new."""
        self.add(item)
        parent = self._parent
        while parent[item] != item:
            parent[item] = parent[parent[item]]
            item = parent[item]
        return item

    def union(self, a, b) -> bool:
        """Join the sets holding a and b. Returns False if they were already one set."""
        root_a, root_b = self.find(a), self.find(b)
        if root_a == root_b:
            return False
        if self._size[root_a] > self._size[root_b]:
            a, b, root_a, root_b = b, a, root_b, root_a   # hang the smaller set under the larger
        self._parent[root_a] = root_b   # the root, not a: hanging a alone would leave the rest of its set behind
        self._size[root_b] += self._size[root_a]
        return True

    def size(self, item) -> int:
        return self._size[self.find(item)]

    def groups(self) -> list[list]:
        """Every set as a sorted list; sets ordered by their smallest item."""
        by_root = {}
        for item in self._parent:
            by_root.setdefault(self.find(item), []).append(item)
        return sorted((sorted(members) for members in by_root.values()), key=lambda members: members[0])
