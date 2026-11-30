"""Runs tests/ in a fresh process, optionally with the LIB-212 bug put back, and prints one result line.

    python3 -I -B checks/mutant_runner.py <none|every|search> <repo root>

The bug goes back in through the public entry point only. Library.handle answers GET /books as usual, then
swaps in the summary of the same request with some filters taken out. That is what a handler returns when it
computes the summary before it applies those filters:

    every   the summary ignores branch, q, genre and format
    search  the summary ignores q, genre and format, but follows the branch picker
"""
import copy
import json
import sys
import unittest

DROPPED = {"none": (), "every": ("branch", "q", "genre", "format"), "search": ("q", "genre", "format")}


def put_the_bug_back(dropped):
    import wrenlib.app as app_module

    original = app_module.Library.handle

    def handle(self, request):
        response = original(self, request)
        try:
            if str(request.get("path") or "").rstrip("/") != "/books" or response.get("status") != 200:
                return response
            query = dict(request.get("query") or {})
            if not any(name in query for name in dropped):
                return response
            bare = dict(request)
            bare["query"] = {key: value for key, value in query.items() if key not in dropped}
            unfiltered = original(self, bare)
            if unfiltered.get("status") != 200:
                return response
            mutated = copy.deepcopy(response)
            mutated["body"]["summary"] = copy.deepcopy(unfiltered["body"]["summary"])
            return mutated
        except Exception:  # a response this runner cannot read is left as it is
            return response

    app_module.Library.handle = handle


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


def main():
    mode, root = sys.argv[1], sys.argv[2]
    sys.path.insert(0, root)
    if DROPPED[mode]:
        put_the_bug_back(DROPPED[mode])
    suite = unittest.defaultTestLoader.discover(root + "/tests", top_level_dir=root)
    result = Rows()
    suite.run(result)
    print("@@ROWS@@" + json.dumps(result.rows))


if __name__ == "__main__":
    main()
