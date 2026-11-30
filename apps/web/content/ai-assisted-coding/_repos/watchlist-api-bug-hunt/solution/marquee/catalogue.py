"""The film catalogue: read-only, loaded once from data/catalogue.json."""
from __future__ import annotations

import json
from pathlib import Path

SEARCH_FIELDS = ("title", "cast", "all")


class Catalogue:
    def __init__(self, titles: list):
        self._titles = list(titles)
        self._by_id = {title["id"]: title for title in self._titles}

    @classmethod
    def from_file(cls, path) -> "Catalogue":
        return cls(json.loads(Path(path).read_text(encoding="utf-8")))

    def get(self, title_id: int):
        """The published title with this id, or None. Members cannot see unpublished titles at all."""
        title = self._by_id.get(title_id)
        return title if title is not None and title["published"] else None

    def search(self, q: str, field: str = "title") -> list:
        """Published titles whose `field` contains q, ignoring case. Most popular first; ties by title, then id."""
        q = q.strip().lower()
        hits = [title for title in self._titles if matches(title, q, field)]
        hits.sort(key=lambda title: (-title["popularity"], title["title"].lower(), title["id"]))
        return hits


def matches(title: dict, q: str, field: str) -> bool:
    if field == "title":
        return title["published"] and q in title["title"].lower()
    if field == "cast":
        return title["published"] and any(q in name.lower() for name in title["cast"])
    if field == "all":
        # The brackets matter: `published and a or b or c` lets an unpublished title in through b or c.
        return title["published"] and (
            q in title["title"].lower()
            or any(q in name.lower() for name in title["cast"])
            or q in title["director"].lower()
        )
    raise ValueError(f"unknown search field {field!r}")


def summary(title: dict) -> dict:
    return {"id": title["id"], "title": title["title"], "year": title["year"], "popularity": title["popularity"]}
