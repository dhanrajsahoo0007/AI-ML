"""Book table search (LIB-204): a text box and two dropdowns. See PRODUCT_REQUEST.md.

Not built yet. Until it is, the list handler calls refuse_new_params() so that a client sending the new
params gets a loud error instead of a quietly unfiltered table.
"""

NEW_PARAMS = ("q", "genre", "format")


def refuse_new_params(query: dict) -> None:
    sent = [name for name in NEW_PARAMS if name in query]
    if sent:
        raise NotImplementedError("LIB-204 is not built yet: " + ", ".join(sent))
