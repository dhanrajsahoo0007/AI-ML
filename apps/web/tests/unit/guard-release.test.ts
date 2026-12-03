import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

// scripts/guard-release.sh (governance card T-023): sample commands in, allowed (0) or refused (2) out. The
// governance gate, the current branch and a PR's base are stubbed through environment variables, so nothing
// here runs the real gate, git or gh.

const SCRIPT = path.resolve(__dirname, "../../../../scripts/guard-release.sh");

interface Options {
  /** Exit status of the stubbed governance gate. */
  gate?: "pass" | "fail";
  branch?: string;
  /** The current branch's upstream (default origin/<branch>). */
  upstream?: string;
  prBase?: string;
  env?: Record<string, string>;
  stdin?: string;
}

function guard(
  command: string | null,
  { gate = "pass", branch = "feature/x", upstream, prBase, env = {}, stdin }: Options = {}
) {
  const result = spawnSync("sh", command === null ? [SCRIPT] : [SCRIPT, command], {
    input: stdin ?? "",
    encoding: "utf8",
    env: {
      NODE_ENV: "test",
      PATH: process.env.PATH,
      GUARD_GOVERNANCE_CMD: gate === "pass" ? "true" : "false",
      GUARD_CURRENT_BRANCH: branch,
      GUARD_CURRENT_UPSTREAM: upstream ?? `origin/${branch}`,
      ...(prBase ? { GUARD_PR_BASE: prBase } : {}),
      ...env,
    },
  });
  return { code: result.status, stderr: result.stderr };
}

describe("guard-release.sh", () => {
  it("allows everyday commands", () => {
    for (const command of [
      "npm test",
      "git push origin feature/governance-checks",
      "git push -u origin development",
      "git merge origin/development",
      "npx wrangler dev",
      "npx wrangler deploy --env preview",
      "npm run db:migrate -w web",
      "DATABASE_URL=postgres://tts:tts@127.0.0.1:54329/tts_dev npm run db:migrate -w web",
      "gh repo view --json visibility",
      "git log main..HEAD",
    ]) {
      expect(guard(command), command).toMatchObject({ code: 0 });
    }
  });

  it("(a) refuses a push or merge to main while the release gate fails, and allows it when it passes", () => {
    const toMain = [
      { command: "git push origin main" },
      { command: "git push origin HEAD:main" },
      { command: "git push origin feature/x:refs/heads/main --force" },
      { command: "git push", branch: "main" },
      { command: "git merge feature/x", branch: "main" },
      { command: "git checkout main && git merge development" },
      { command: "gh pr merge 42 --squash", prBase: "main" },
      // Governance review B7: forced refspecs, and a bare push to an upstream that is main.
      { command: "git push origin +main" },
      { command: "git push origin HEAD:+main" },
      { command: "git push --force origin +HEAD:main" },
      { command: "git push origin +refs/heads/main" },
      { command: "git push", branch: "feature/x", upstream: "origin/main" },
      { command: "git push -u origin", branch: "feature/x", upstream: "origin/main" },
      { command: "git fetch && git push --force-with-lease", branch: "hotfix", upstream: "origin/main" },
    ];
    for (const { command, ...options } of toMain) {
      const refused = guard(command, { ...options, gate: "fail" });
      expect(refused.code, command).toBe(2);
      expect(refused.stderr).toMatch(/governance gate fails in release mode/);
      expect(guard(command, { ...options, gate: "pass" }).code, command).toBe(0);
    }
    // Not main: the gate is not consulted.
    expect(guard("gh pr merge 42 --squash", { prBase: "development", gate: "fail" }).code).toBe(0);
    expect(guard("git push origin feature/main-menu", { gate: "fail" }).code).toBe(0);
    expect(guard("git push origin +feature/main-menu", { gate: "fail" }).code).toBe(0);
    // A bare push whose upstream is not main, or an explicit other refspec from a branch tracking main.
    expect(guard("git push", { branch: "feature/x", upstream: "origin/feature/x", gate: "fail" }).code).toBe(0);
    expect(guard("git push", { branch: "feature/x", upstream: "none", gate: "fail" }).code).toBe(0);
    expect(
      guard("git push origin feature/x", { branch: "feature/x", upstream: "origin/main", gate: "fail" }).code
    ).toBe(0);
    expect(guard("git push --tags", { branch: "feature/x", upstream: "origin/main", gate: "fail" }).code).toBe(0);
  });

  it("(b) refuses wrangler against production or staging", () => {
    for (const command of [
      "npx wrangler deploy --env production",
      "cd apps/web && npx wrangler secret put SECTIONS_KILL --env=production",
      "npx wrangler rollback abc --env staging --message x",
      "wrangler tail -e production",
    ]) {
      const result = guard(command);
      expect(result.code, command).toBe(2);
      expect(result.stderr).toMatch(/wrangler with --env production or --env staging/);
    }
  });

  it("(c) refuses migrations against a database that is not local", () => {
    const remote = "postgres://u:secret@ep-cool-1234.eu-central-1.aws.neon.tech/neondb?sslmode=require";
    const inline = guard(`DATABASE_URL=${remote} npm run db:migrate -w web`);
    expect(inline.code).toBe(2);
    expect(inline.stderr).toMatch(/non-local database/);
    expect(inline.stderr).not.toContain("secret"); // credentials are masked in the message
    expect(guard("npm run db:migrate -w web", { env: { DATABASE_URL: remote } }).code).toBe(2);
    expect(guard(`DATABASE_URL_DIRECT='${remote}' npx drizzle-kit migrate`).code).toBe(2);
    expect(
      guard("npm run db:migrate -w web", { env: { DATABASE_URL: "postgres://tts:tts@localhost:54329/tts" } }).code
    ).toBe(0);
  });

  it("(d) refuses a change of repository visibility", () => {
    for (const command of [
      "gh repo edit --visibility public --accept-visibility-change-consequences",
      "gh api -X PATCH repos/owner/repo -F private=false",
      "gh api repos/owner/repo --method PATCH -f visibility=public",
    ]) {
      expect(guard(command).code, command).toBe(2);
    }
  });

  it("reads the command from stdin, including an agent hook's JSON payload", () => {
    expect(guard(null, { stdin: "npx wrangler deploy --env production\n" }).code).toBe(2);
    const payload = JSON.stringify({
      tool_name: "Bash",
      tool_input: { command: "npx wrangler deploy --env production" },
    });
    expect(guard(null, { stdin: payload }).code).toBe(2);
    expect(guard(null, { stdin: JSON.stringify({ tool_input: { command: "npm test" } }) }).code).toBe(0);
    expect(guard(null, { stdin: "" }).code).toBe(1);
  });
});
