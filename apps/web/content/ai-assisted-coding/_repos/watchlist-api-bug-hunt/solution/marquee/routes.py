"""The route table. See Router for how a request picks its route."""
from marquee.router import Router


def build_routes(h) -> Router:
    r = Router()
    r.add("POST", "/lists", h.create_list, name="create_list", schema="new_list")
    r.add("GET", "/lists", h.my_lists, name="my_lists")
    r.add("GET", "/lists/{list_id}", h.get_list, name="get_list")
    r.add("POST", "/lists/{list_id}/items", h.add_item, name="add_item", schema="add_item")
    r.add("PATCH", "/lists/{list_id}/items/{title_id}", h.mark_watched, name="mark_watched", schema="mark_watched")
    # FS-88: clear every watched title in one call. The first match wins, so this literal route must come
    # before the {title_id} route below, which would otherwise take "watched" as a title id.
    r.add("DELETE", "/lists/{list_id}/items/watched", h.clear_watched, name="clear_watched")
    r.add("DELETE", "/lists/{list_id}/items/{title_id}", h.remove_item, name="remove_item")
    # The catalogue is public: no token needed to browse it. Same rule: /titles/search before /titles/{title_id}.
    r.add("GET", "/titles/search", h.search, name="search", public=True)
    r.add("GET", "/titles/{title_id}", h.get_title, name="get_title", public=True)
    return r
