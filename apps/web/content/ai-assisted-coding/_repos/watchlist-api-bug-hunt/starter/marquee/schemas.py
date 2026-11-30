"""Request body schemas, and the checker the validate middleware runs before a handler sees a body."""

SCHEMAS = {
    "new_list": {"name": str},
    "add_item": {"title_id": int},
    "mark_watched": {"watched": bool},
}

MAX_NAME = 60


def check_body(schema_name: str, body) -> list:
    """Return the problems with `body`. An empty list means the body is fine."""
    fields = SCHEMAS[schema_name]
    if not isinstance(body, dict):
        return ["the body must be a JSON object"]
    problems = []
    for name, kind in fields.items():
        if name not in body:
            problems.append(f"{name} is required")
        elif not is_kind(body[name], kind):
            problems.append(f"{name} must be {kind.__name__}")
    for name in body:
        if name not in fields:
            problems.append(f"{name} is not allowed")
    name = body.get("name")
    if schema_name == "new_list" and isinstance(name, str) and not 1 <= len(name.strip()) <= MAX_NAME:
        problems.append(f"name must be 1 to {MAX_NAME} characters")
    return problems


def is_kind(value, kind) -> bool:
    if kind is int:
        # True and False are ints in Python; a title id is not.
        return isinstance(value, int) and not isinstance(value, bool)
    return isinstance(value, kind)
