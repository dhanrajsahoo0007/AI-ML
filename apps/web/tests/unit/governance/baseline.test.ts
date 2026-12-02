import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { baselineFile } from "../../../scripts/governance/baseline";
import { runCli, type CliDeps } from "../../../scripts/governance/index";
import { filesOnDisk } from "../../../scripts/governance/context";
import { fakeCheck, tempFixture, TODAY } from "./helpers";
import type { Check, Finding } from "../../../scripts/governance/types";

const finding = (key: string): Omit<Finding, "check"> => ({
  key,
  severity: "error",
  message: `bad ${key}`,
  fix: "fix",
});
const ratchet = (...keys: string[]) => fakeCheck("G-IP-04", keys.map(finding), { baseline: true });

function setup(baseline?: string[]) {
  const dir = tempFixture("pass");
  if (baseline) {
    fs.mkdirSync(path.join(dir, "governance/baselines"), { recursive: true });
    fs.writeFileSync(path.join(dir, baselineFile("G-IP-04")), `# header\n${baseline.join("\n")}\n`);
  }
  const out: string[] = [];
  const err: string[] = [];
  const deps = (checks: Check[]): CliDeps => ({
    checks,
    context: { repoRoot: dir, today: TODAY, trackedFiles: () => filesOnDisk(dir) },
    env: {},
    out: (line) => out.push(line),
    err: (line) => err.push(line),
  });
  const read = () => {
    const file = path.join(dir, baselineFile("G-IP-04"));
    return fs.existsSync(file) ? fs.readFileSync(file, "utf8") : null;
  };
  return { dir, out, err, deps, read };
}

describe("baselines", () => {
  it("a baselined finding passes and is listed as baselined", async () => {
    const t = setup(["old-1", "old-2"]);
    expect(await runCli([], t.deps([ratchet("old-1", "old-2")]))).toBe(0);
    expect(t.out[0]).toBe("G-IP-04 baselined old-1  bad old-1  → fix");
    expect(t.out.at(-1)).toMatch(/0 error\(s\), 0 warning\(s\), 2 baselined/);
  });

  it("a finding not in the baseline fails", async () => {
    const t = setup(["old-1"]);
    expect(await runCli([], t.deps([ratchet("old-1", "new-1")]))).toBe(1);
    expect(t.out[0]).toBe("G-IP-04 error new-1  bad new-1  → fix");
  });

  it("a stale entry (its finding is gone) fails", async () => {
    const t = setup(["old-1", "fixed-1"]);
    expect(await runCli([], t.deps([ratchet("old-1")]))).toBe(1);
    expect(t.out[0]).toMatch(
      /^G-IP-04 error governance\/baselines\/G-IP-04.txt:3 {2}stale baseline entry "fixed-1": that finding no longer exists/
    );
  });

  it("a stale entry is not reported when the check did not run (--only)", async () => {
    const t = setup(["fixed-1"]);
    expect(await runCli(["--only", "G-DOC-01"], t.deps([ratchet(), fakeCheck("G-DOC-01", [])]))).toBe(0);
  });

  it("a baseline for a check that does not allow one, or for an unknown check, fails", async () => {
    const t = setup();
    fs.mkdirSync(path.join(t.dir, "governance/baselines"), { recursive: true });
    fs.writeFileSync(path.join(t.dir, baselineFile("G-DOC-01")), "a\n");
    fs.writeFileSync(path.join(t.dir, baselineFile("G-OLD-01")), "a\n");
    expect(await runCli([], t.deps([fakeCheck("G-DOC-01", [finding("a")])]))).toBe(1);
    expect(t.out.join("\n")).toMatch(/G-DOC-01 does not allow a baseline/);
    expect(t.out.join("\n")).toMatch(/baseline file for G-OLD-01, which is not a registered check/);
  });

  it("--update-baseline refuses to add entries and writes nothing", async () => {
    const t = setup(["old-1"]);
    const before = t.read();
    expect(await runCli(["--update-baseline"], t.deps([ratchet("old-1", "new-1")]))).toBe(1);
    expect(t.err).toContain("  G-IP-04 new-1");
    expect(t.read()).toBe(before);
  });

  it("--update-baseline removes stale entries, and deletes an empty baseline", async () => {
    const t = setup(["old-1", "fixed-1"]);
    expect(await runCli(["--update-baseline"], t.deps([ratchet("old-1")]))).toBe(0);
    expect(
      t
        .read()
        ?.split("\n")
        .filter((l) => l && !l.startsWith("#"))
    ).toEqual(["old-1"]);
    expect(await runCli(["--update-baseline"], t.deps([ratchet()]))).toBe(0);
    expect(t.read()).toBeNull();
  });

  it("--update-baseline --allow-grow may add entries (a new check's first baseline)", async () => {
    const t = setup();
    expect(await runCli(["--update-baseline", "--allow-grow"], t.deps([ratchet("b", "a")]))).toBe(0);
    expect(t.read()).toMatch(/^# G-IP-04 .*\n# This list may only shrink.*\na\nb\n$/);
    expect(t.out.at(-1)).toMatch(/2 baselined, 0 suppressed: PASS$/);
  });

  it("never baselines a crash", async () => {
    const t = setup(["check-crashed"]);
    const crash = fakeCheck("G-IP-04", [], {
      baseline: true,
      run: () => {
        throw new Error("boom");
      },
    });
    expect(await runCli([], t.deps([crash]))).toBe(1);
  });
});
