import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import gId01 from "../../../scripts/governance/checks/g-id-01-business-identity";
import { CRASH_KEY } from "../../../scripts/governance/baseline";
import { parseArgs, runCli, selectChecks, type CliDeps } from "../../../scripts/governance/index";
import { fakeCheck, FIXTURES, tempFixture, TODAY, TODO_BUSINESS } from "./helpers";
import { filesOnDisk } from "../../../scripts/governance/context";
import type { Check } from "../../../scripts/governance/types";

function deps(checks: Check[], fixture = path.join(FIXTURES, "pass"), extra: Partial<CliDeps> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    deps: {
      checks,
      context: { repoRoot: fixture, today: TODAY, trackedFiles: () => filesOnDisk(fixture) },
      env: {},
      out: (line: string) => out.push(line),
      err: (line: string) => err.push(line),
      ...extra,
    } satisfies CliDeps,
  };
}

const ERROR = { key: "a", severity: "error" as const, message: "broken", fix: "mend it" };
const WARN = { key: "b", severity: "warn" as const, message: "odd", fix: "look at it" };

describe("parseArgs", () => {
  it("defaults to pr mode with nothing else", () => {
    expect(parseArgs([])).toEqual({ mode: "pr", only: null, json: null, updateBaseline: false, allowGrow: false });
  });

  it("reads every option, also as --name=value", () => {
    expect(
      parseArgs([
        "--mode=release",
        "--only",
        "G-DOC-*, G-ID-01",
        "--json",
        "out.json",
        "--update-baseline",
        "--allow-grow",
      ])
    ).toEqual({
      mode: "release",
      only: ["G-DOC-*", "G-ID-01"],
      json: "out.json",
      updateBaseline: true,
      allowGrow: true,
    });
  });

  it.each([
    [["--mode", "nightly"], /--mode must be one of/],
    [["--mode"], /--mode needs a value/],
    [["--verbose"], /unknown argument --verbose/],
    [["--allow-grow"], /--allow-grow only works with --update-baseline/],
  ])("rejects %j", (argv, message) => {
    expect(parseArgs(argv)).toMatch(message);
  });
});

describe("selectChecks", () => {
  const checks = [
    fakeCheck("G-DOC-01", []),
    fakeCheck("G-DOC-02", []),
    fakeCheck("G-CAL-01", [], { modes: ["scheduled"] }),
  ];

  it("keeps the checks of the mode", () => {
    expect((selectChecks(checks, "pr", null) as Check[]).map((c) => c.id)).toEqual(["G-DOC-01", "G-DOC-02"]);
  });

  it("narrows by --only with * globs", () => {
    expect((selectChecks(checks, "pr", ["g-doc-*"]) as Check[]).map((c) => c.id)).toEqual(["G-DOC-01", "G-DOC-02"]);
    expect((selectChecks(checks, "scheduled", ["G-CAL-01"]) as Check[]).map((c) => c.id)).toEqual(["G-CAL-01"]);
  });

  it("rejects an --only pattern that matches no check", () => {
    expect(selectChecks(checks, "pr", ["G-NOPE-*"])).toMatch(/no check matches G-NOPE-\*/);
  });
});

describe("runCli", () => {
  it("exits 0 and prints PASS when there are no findings", async () => {
    const t = deps([fakeCheck("G-DOC-01", [])]);
    expect(await runCli([], t.deps)).toBe(0);
    expect(t.out.at(-1)).toMatch(/pr mode, 2026-12-03\): 1 check\(s\), 0 error\(s\).*: PASS$/);
  });

  it("exits 0 on warnings only", async () => {
    const t = deps([fakeCheck("G-DOC-01", [WARN])]);
    expect(await runCli([], t.deps)).toBe(0);
    expect(t.out[0]).toBe("G-DOC-01 warn b  odd  → look at it");
  });

  it("exits 1 on an error and prints the finding line with its fix", async () => {
    const t = deps([fakeCheck("G-DOC-01", [{ ...ERROR, file: "governance/README.md", line: 3 }])]);
    expect(await runCli([], t.deps)).toBe(1);
    expect(t.out[0]).toBe("G-DOC-01 error governance/README.md:3  broken  → mend it");
    expect(t.out.at(-1)).toMatch(/1 error\(s\).*: FAIL$/);
    expect(t.out).toContainEqual(expect.stringMatching(/^docs\s+1\s+1\s+0\s+0\s+0$/));
  });

  it("runs only the checks of the mode", async () => {
    const t = deps([fakeCheck("G-CAL-01", [ERROR], { modes: ["scheduled"] }), fakeCheck("G-DOC-01", [])]);
    expect(await runCli(["--mode", "pr"], t.deps)).toBe(0);
    expect(await runCli(["--mode", "scheduled"], t.deps)).toBe(1);
  });

  it("--only runs a subset", async () => {
    const t = deps([fakeCheck("G-DOC-01", [ERROR]), fakeCheck("G-PR-01", [])]);
    expect(await runCli(["--only", "G-PR-*"], t.deps)).toBe(0);
    expect(t.out.at(-1)).toMatch(/1 check\(s\)/);
  });

  it("exits 2 on a usage error", async () => {
    const t = deps([fakeCheck("G-DOC-01", [])]);
    expect(await runCli(["--only", "G-ZZ-01"], t.deps)).toBe(2);
    expect(await runCli(["--bogus"], t.deps)).toBe(2);
    expect(t.err).toEqual([
      "check:governance: --only: no check matches G-ZZ-01",
      "check:governance: unknown argument --bogus",
    ]);
  });

  it("turns a crashing check into an error and still runs the others", async () => {
    const crash = fakeCheck("G-DOC-01", [], {
      run: () => {
        throw new Error("boom");
      },
    });
    const t = deps([crash, fakeCheck("G-DOC-02", [WARN])]);
    expect(await runCli([], t.deps)).toBe(1);
    expect(t.out).toContainEqual(expect.stringContaining(`G-DOC-01 error ${CRASH_KEY}  the check crashed: boom`));
    expect(t.out).toContainEqual(expect.stringContaining("G-DOC-02 warn"));
  });

  it("writes --json and appends the Markdown summary to GITHUB_STEP_SUMMARY", async () => {
    const dir = tempFixture("pass");
    const summary = path.join(dir, "summary.md");
    const json = path.join(dir, "report.json");
    const t = deps([fakeCheck("G-DOC-01", [ERROR])], dir, { env: { GITHUB_STEP_SUMMARY: summary } });
    expect(await runCli(["--json", json], t.deps)).toBe(1);
    const report = JSON.parse(fs.readFileSync(json, "utf8"));
    expect(report).toMatchObject({ mode: "pr", passed: false, totals: { errors: 1 } });
    expect(report.findings[0]).toMatchObject({ check: "G-DOC-01", key: "a", status: "new" });
    const markdown = fs.readFileSync(summary, "utf8");
    expect(markdown).toMatch(/^### Governance \(pr mode\): FAIL/);
    expect(markdown).toContain("| G-DOC-01 | error | a | broken | mend it |");
  });
});

describe("governance-allow", () => {
  const fail = path.join(FIXTURES, "fail");

  it("suppresses a finding whose line, or the line before, names the check and gives a reason", async () => {
    const t = deps([gId01], fail);
    t.deps.context = { ...t.deps.context, business: TODO_BUSINESS };
    expect(await runCli(["--mode", "release"], t.deps)).toBe(1);
    expect(t.out).toContainEqual(
      "G-ID-01 suppressed apps/web/src/config/business.ts:9  business.SELLER_ADDRESS is still a TODO value, " +
        "and the paywall (features.yaml paywall.production) and the newsletter (sections.yaml letters " +
        "release.production) is on in production  → allowed: the fixture's address is decided elsewhere"
    );
    expect(t.out.at(-1)).toMatch(/2 error\(s\), 0 warning\(s\), 0 baselined, 1 suppressed: FAIL$/);
  });

  it("does not suppress another check's finding, a finding without a line, or a comment without a reason", async () => {
    const dir = tempFixture("pass");
    fs.writeFileSync(
      path.join(dir, "notes.md"),
      ["governance-allow: G-DOC-02 wrong check", "line two", "<!-- governance-allow: G-DOC-01 -->", "line four"].join(
        "\n"
      )
    );
    const t = deps(
      [
        fakeCheck("G-DOC-01", [
          { ...ERROR, key: "x", file: "notes.md", line: 2 },
          { ...ERROR, key: "y", file: "notes.md", line: 4 },
          { ...ERROR, key: "z", file: "notes.md" },
        ]),
      ],
      dir
    );
    expect(await runCli([], t.deps)).toBe(1);
    expect(t.out.at(-1)).toMatch(/3 error\(s\), 0 warning\(s\), 0 baselined, 0 suppressed/);
  });

  it("accepts the comment on the finding's own line, inside an HTML comment", async () => {
    const dir = tempFixture("pass");
    fs.writeFileSync(path.join(dir, "notes.md"), "text <!-- governance-allow: G-DOC-01 reviewed by owner -->\n");
    const t = deps([fakeCheck("G-DOC-01", [{ ...ERROR, file: "notes.md", line: 1 }])], dir);
    expect(await runCli([], t.deps)).toBe(0);
    expect(t.out[0]).toMatch(/→ allowed: reviewed by owner$/);
  });
});
