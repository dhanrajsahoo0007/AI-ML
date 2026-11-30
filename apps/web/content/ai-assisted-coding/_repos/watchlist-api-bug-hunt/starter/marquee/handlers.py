"""Route handlers. Each one is `async def handler(req, res)`: it answers through `res` and returns nothing.

By the time a handler runs, the middleware has checked the token (`req.user`), the rate limit and the body.
Path params in `req.params` are strings, exactly as they appeared in the path.
"""
from __future__ import annotations

from marquee.catalogue import SEARCH_FIELDS, summary


class Handlers:
    def __init__(self, catalogue, lists):
        self.catalogue = catalogue
        self.lists = lists  # a ListRepo

    async def create_list(self, req, res):
        lst = {"id": self.lists.new_id(), "name": req.body["name"].strip(), "owner": req.user, "items": []}
        await self.lists.save(lst)
        res.send(201, lst)

    async def my_lists(self, req, res):
        lists = await self.lists.lists_of(req.user)
        res.send(200, {"lists": [{"id": lst["id"], "name": lst["name"], "count": len(lst["items"])}
                                 for lst in lists]})

    async def get_list(self, req, res):
        lst = await self._owned_list(req, res)
        if lst is None:
            return
        res.send(200, lst)

    async def add_item(self, req, res):
        lst = await self.lists.load(req.params["list_id"])
        if lst is None:
            return res.error(404, "list_not_found", "no such list")
        if lst["owner"] != req.user:
            res.error(403, "forbidden", "this list belongs to someone else")
        title = self.catalogue.get(req.body["title_id"])
        if title is None:
            return res.error(404, "unknown_title", "no such title")
        lst["items"].append({"title_id": title["id"], "watched": False})
        self.lists.save(lst)
        res.send(201, {"added": True, "list": lst})

    async def mark_watched(self, req, res):
        lst = await self._owned_list(req, res)
        if lst is None:
            return
        title_id = req.params["title_id"]
        for item in lst["items"]:
            if item["title_id"] == title_id:
                item["watched"] = req.body["watched"]
                await self.lists.save(lst)
                return res.send(200, lst)
        res.error(404, "not_in_list", "that title is not on this list")

    async def remove_item(self, req, res):
        lst = await self._owned_list(req, res)
        if lst is None:
            return
        title_id = req.params["title_id"]
        remaining = [item for item in lst["items"] if item["title_id"] != title_id]
        await self.lists.save(lst)
        res.send(204)

    async def clear_watched(self, req, res):
        lst = await self._owned_list(req, res)
        if lst is None:
            return
        before = len(lst["items"])
        lst["items"] = [item for item in lst["items"] if not item["watched"]]
        await self.lists.save(lst)
        res.send(200, {"removed": before - len(lst["items"]), "list": lst})

    async def search(self, req, res):
        q = str(req.query.get("q", "")).strip()
        field = req.query.get("field", "title")
        if not q or field not in SEARCH_FIELDS:
            return res.error(400, "invalid_query", f"q is required; field is one of {', '.join(SEARCH_FIELDS)}")
        results = [summary(title) for title in self.catalogue.search(q, field)]
        res.send(200, {"results": results, "count": len(results)})

    async def get_title(self, req, res):
        raw = req.params["title_id"]
        if not (raw.isascii() and raw.isdigit()):
            return res.error(400, "invalid_title_id", "title ids are numbers")
        title = self.catalogue.get(int(raw))
        if title is None:
            return res.error(404, "unknown_title", "no such title")
        res.send(200, {key: value for key, value in title.items() if key != "published"})

    async def _owned_list(self, req, res):
        """The list named in the path if it exists and is the caller's. Otherwise answer, and return None."""
        lst = await self.lists.load(req.params["list_id"])
        if lst is None:
            res.error(404, "list_not_found", "no such list")
            return None
        if lst["owner"] != req.user:
            res.error(403, "forbidden", "this list belongs to someone else")
            return None
        return lst
