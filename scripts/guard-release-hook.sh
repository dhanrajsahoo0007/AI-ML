#!/bin/sh
# Release guard for agent sessions started outside this repository (governance hardening B4).
#
# .claude/settings.json runs scripts/guard-release.sh only for sessions started inside this repository. A session
# started in another folder that works in a checkout or worktree of this repository by path never fires that hook.
# Install a copy of this script as a PreToolUse hook on Bash in that folder's .claude/settings.json (see
# governance/README.md, "Local enforcement"). For every shell command it:
#
#   1. exits 0 at once, without starting node, when the payload mentions none of: push, merge, wrangler, migrate,
#      "gh repo", "gh api";
#   2. otherwise works out which folder the command targets: a leading `cd <path> &&` (or `;`), else the first
#      `git -C <path>`, else the payload's `cwd` (relative paths against `cwd`);
#   3. walks up to that folder's git checkout root; if the checkout has scripts/guard-release.sh and its `origin`
#      remote ends with /<EXPECTED_REPO>(.git) or :<EXPECTED_REPO>(.git), runs that guard with the same payload and
#      exits with its code (2 refuses the command);
#   4. any other repository or folder: exit 0, untouched.
#
# It never blocks on its own failure: when it cannot decide (no node or git, a payload it can't read, a folder that
# doesn't exist), it exits 0 and prints one line to stderr.
#
# Input: the hook payload on stdin, JSON with `tool_input.command` and `cwd`.
# Environment: GUARD_HOOK_REPO overrides the expected repository name (default AI-ML). Everything else in the
# environment reaches scripts/guard-release.sh unchanged.

set -u

EXPECTED_REPO="${GUARD_HOOK_REPO:-AI-ML}"

payload="$(cat)"

# 1. The fast path: no shell-out at all for everyday commands.
case "$payload" in
  *push* | *merge* | *wrangler* | *migrate* | *"gh repo"* | *"gh api"*) ;;
  *) exit 0 ;;
esac

undecided() {
  echo "guard-release-hook: not checked: $1" >&2
  exit 0
}

command -v node >/dev/null 2>&1 || undecided "node is not on PATH"
command -v git >/dev/null 2>&1 || undecided "git is not on PATH"

# 2. The folder the command targets.
target="$(printf '%s' "$payload" | node -e '
  const path = require("node:path");
  let s = "";
  process.stdin.on("data", (d) => (s += d)).on("end", () => {
    let j;
    try {
      j = JSON.parse(s);
    } catch {
      process.exit(3);
    }
    const cmd = String((j && j.tool_input && j.tool_input.command) || (j && j.command) || "");
    const cwd = typeof (j && j.cwd) === "string" && j.cwd ? j.cwd : process.cwd();
    const arg = String.raw`("([^"]*)"|'"'"'([^'"'"']*)'"'"'|([^\s;&|]+))`;
    const lead = cmd.match(new RegExp(String.raw`^\s*cd\s+` + arg + String.raw`\s*(&&|;)`));
    const gitC = cmd.match(new RegExp(String.raw`(^|[\s;&|(])git\s+-C\s+` + arg));
    const m = lead ? lead.slice(1) : gitC ? gitC.slice(2) : null;
    let dir = m ? (m[1] ?? m[2] ?? m[3]) : cwd;
    if (dir === "~" || dir.startsWith("~/")) dir = (process.env.HOME || "") + dir.slice(1);
    process.stdout.write(path.resolve(cwd, dir));
  });
' 2>/dev/null)" || undecided "the hook payload is not valid JSON"

[ -d "$target" ] || undecided "the command runs in a folder that does not exist ($target)"

# 3. Its checkout, if it is one of this repository.
root="$(git -C "$target" rev-parse --show-toplevel 2>/dev/null)" || exit 0
guard="$root/scripts/guard-release.sh"
[ -f "$guard" ] || exit 0
origin="$(git -C "$root" remote get-url origin 2>/dev/null)" || exit 0
origin="${origin%/}"
case "$origin" in
  */"$EXPECTED_REPO".git | *:"$EXPECTED_REPO".git | */"$EXPECTED_REPO" | *:"$EXPECTED_REPO") ;;
  *) exit 0 ;;
esac

printf '%s' "$payload" | sh "$guard"
exit $?
