import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// scripts/guard-release-hook.sh (governance hardening B4): the hook for agent sessions started outside this
// repository. It finds the checkout a command targets and runs that checkout's scripts/guard-release.sh only when the
// checkout is this repository. Fixtures are throwaway git repositories whose guard is a stub that records the payload
// it got and exits with $STUB_EXIT; the last test runs the real guard of this checkout.

const HOOK = path.resolve(__dirname, "../../../../scripts/guard-release-hook.sh");
const REPO_ROOT = path.resolve(__dirname, "../../../..");

let tmp: string;
let ours: string;
let oursNoGit: string;
let other: string;
let lookalike: string;
let noGuard: string;
let plain: string;

const STUB = `#!/bin/sh
cat > "$(dirname "$0")/../payload.txt"
exit "\${STUB_EXIT:-2}"
`;

function repo(name: string, origin: string | null, guard = true) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
  fs.mkdirSync(path.join(dir, "apps", "web"), { recursive: true });
  execFileSync("git", ["init", "-q", dir]);
  if (origin) execFileSync("git", ["-C", dir, "remote", "add", "origin", origin]);
  if (guard) fs.writeFileSync(path.join(dir, "scripts", "guard-release.sh"), STUB, { mode: 0o755 });
  return dir;
}

beforeAll(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "guard-hook-")));
  ours = repo("ours", "https://github.com/someone/AI-ML.git");
  oursNoGit = repo("ours-ssh", "git@github.com:someone/AI-ML");
  other = repo("other", "https://github.com/someone/other-repo.git");
  lookalike = repo("lookalike", "https://github.com/someone/NOT-AI-ML.git");
  noGuard = repo("no-guard", "https://github.com/someone/AI-ML.git", false);
  plain = path.join(tmp, "plain");
  fs.mkdirSync(plain);
});
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

function hook(command: string, cwd: string, { env = {}, raw }: { env?: Record<string, string>; raw?: string } = {}) {
  const input = raw ?? JSON.stringify({ tool_name: "Bash", tool_input: { command }, cwd });
  const result = spawnSync("sh", [HOOK], {
    input,
    encoding: "utf8",
    cwd: plain,
    env: { NODE_ENV: "test", PATH: process.env.PATH ?? "", HOME: process.env.HOME ?? "", ...env },
  });
  return { code: result.status, stderr: result.stderr };
}

/** The payload the stub guard of `dir` received, or null; clears it. */
function received(dir: string): string | null {
  const file = path.join(dir, "payload.txt");
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, "utf8");
  fs.rmSync(file);
  return text;
}

describe("guard-release-hook.sh", () => {
  it("lets everyday commands through without starting node", () => {
    // PATH without node: the fast path must not need it.
    const bare = { PATH: "/usr/bin:/bin" };
    for (const command of ["npm test", "ls -la", "git status", "git log main..HEAD"]) {
      expect(hook(command, ours, { env: bare }), command).toEqual({ code: 0, stderr: "" });
    }
    expect(received(ours)).toBeNull();
  });

  it("runs this repository's guard for a checkout found from cwd, and returns its exit code", () => {
    const res = hook("git push origin main", ours);
    expect(res.code).toBe(2);
    expect(JSON.parse(received(ours)!)).toMatchObject({ tool_input: { command: "git push origin main" } });
    expect(
      hook("npx wrangler deploy --env production", path.join(ours, "apps", "web"), { env: { STUB_EXIT: "0" } }).code
    ).toBe(0);
    expect(received(ours)).not.toBeNull();
    // An ssh origin without .git is the same repository.
    expect(hook("gh api repos/x/y -f private=false", oursNoGit).code).toBe(2);
    expect(received(oursNoGit)).not.toBeNull();
  });

  it("follows a leading cd or git -C to the checkout the command targets", () => {
    expect(hook(`cd ${ours} && git push origin main`, plain).code).toBe(2);
    expect(received(ours)).not.toBeNull();
    expect(hook(`cd '${path.join(ours, "apps")}'; npm run db:migrate -w web`, plain).code).toBe(2);
    expect(received(ours)).not.toBeNull();
    expect(hook(`git -C "${ours}" merge development`, plain).code).toBe(2);
    expect(received(ours)).not.toBeNull();
    expect(hook("cd ../ours && git push", path.join(tmp, "plain")).code).toBe(2);
    expect(received(ours)).not.toBeNull();
    // A cd into another repository wins over a cwd inside ours.
    expect(hook(`cd ${other} && git push origin main`, ours)).toEqual({ code: 0, stderr: "" });
    expect(received(ours)).toBeNull();
    expect(received(other)).toBeNull();
  });

  it("leaves other repositories and plain folders untouched", () => {
    for (const dir of [other, lookalike, noGuard, plain]) {
      expect(hook("git push origin main", dir), dir).toEqual({ code: 0, stderr: "" });
      expect(received(dir), dir).toBeNull();
    }
  });

  it("never blocks on its own failure: exit 0 and one line on stderr", () => {
    const broken = hook("", ours, { raw: '{"tool_input": {"command": "git push origin main"' });
    expect(broken.code).toBe(0);
    expect(broken.stderr.trim().split("\n")).toHaveLength(1);
    expect(broken.stderr).toMatch(/^guard-release-hook: not checked: /);

    const missing = hook(`cd ${path.join(tmp, "nope")} && git push origin main`, plain);
    expect(missing.code).toBe(0);
    expect(missing.stderr).toMatch(/does not exist/);

    const noNode = hook("git push origin main", ours, { env: { PATH: "/usr/bin:/bin" } });
    // macOS and most Linux images have no node in /usr/bin; where they do, the guard runs instead.
    if (noNode.stderr)
      expect(noNode).toEqual({ code: 0, stderr: "guard-release-hook: not checked: node is not on PATH\n" });
    received(ours);
  });

  it("takes the expected repository name from GUARD_HOOK_REPO", () => {
    expect(hook("git push origin main", other, { env: { GUARD_HOOK_REPO: "other-repo" } }).code).toBe(2);
    expect(received(other)).not.toBeNull();
    expect(hook("git push origin main", ours, { env: { GUARD_HOOK_REPO: "other-repo" } }).code).toBe(0);
    expect(received(ours)).toBeNull();
  });

  it("runs the real guard of this checkout when it is a checkout of this repository", () => {
    const origin = spawnSync("git", ["-C", REPO_ROOT, "remote", "get-url", "origin"], {
      encoding: "utf8",
    }).stdout.trim();
    const name = origin
      .replace(/\/$/, "")
      .replace(/\.git$/, "")
      .split(/[/:]/)
      .pop()!;
    const env = {
      GUARD_HOOK_REPO: name,
      GUARD_GOVERNANCE_CMD: "false",
      GUARD_CURRENT_BRANCH: "feature/x",
      GUARD_CURRENT_UPSTREAM: "none",
    };
    if (!name) return; // no origin (an exported tree): nothing to match
    const refused = hook("git push origin main", path.join(REPO_ROOT, "apps", "web"), { env });
    expect(refused.code).toBe(2);
    expect(refused.stderr).toMatch(/governance gate fails in release mode/);
    expect(hook("git push origin feature/x", REPO_ROOT, { env }).code).toBe(0);
  });
});
