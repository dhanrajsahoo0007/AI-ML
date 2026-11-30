"""Runs tests/ in a fresh process, optionally with one Part 3 bug put back, and prints one result line.

    python3 -I -B checks/mutant_runner.py <none|route|limit> <repo root>

The bug goes back in through the public entry point only, by wrapping App.handle, so it works whatever shape
your fix took:

    route   DELETE /lists/<id>/items/watched never reaches clear-watched: it is answered the way the
            remove-one-title route answers a title id that is not a number
    limit   a request without a token is never rate limited: each one arrives from a caller never seen before
"""
import itertools
import json
import re
import sys
import unittest

CLEAR_WATCHED = re.compile(r"^/?lists/[^/]+/items/watched/?$")


def put_the_bug_back(mode: str) -> None:
    import marquee.app as app_module

    original = app_module.App.handle
    fresh_callers = itertools.count(1)

    async def handle(self, request):
        method = str(request.get("method", "")).upper()
        if mode == "route" and method == "DELETE" and CLEAR_WATCHED.match(str(request.get("path", ""))):
            return {"status": 400, "body": {"error": {"code": "invalid_title_id", "message": "title ids are numbers"}}}
        headers = request.get("headers") or {}
        if mode == "limit" and not any(str(name).lower() == "authorization" for name in headers):
            request = dict(request, client=f"never-seen-{next(fresh_callers)}")
        return await original(self, request)

    app_module.App.handle = handle


class Rows(unittest.TestResult):
    def __init__(self):
        super().__init__()
        self.rows = {}

    def startTest(self, test):
        super().startTest(test)
        self.rows[test.id()] = "pass"

    def addFailure(self, test, err):
        super().addFailure(test, err)
        self.rows[test.id()] = "fail"

    def addError(self, test, err):
        super().addError(test, err)
        self.rows[getattr(test, "id", lambda: str(test))()] = "error"

    def addSubTest(self, test, subtest, err):
        super().addSubTest(test, subtest, err)
        if err is not None:
            self.rows[test.id()] = "fail"


def main() -> None:
    mode, root = sys.argv[1], sys.argv[2]
    sys.path.insert(0, root)
    if mode != "none":
        put_the_bug_back(mode)
    suite = unittest.defaultTestLoader.discover(root + "/tests", top_level_dir=root)
    result = Rows()
    suite.run(result)
    print("@@ROWS@@" + json.dumps(result.rows))


if __name__ == "__main__":
    main()
