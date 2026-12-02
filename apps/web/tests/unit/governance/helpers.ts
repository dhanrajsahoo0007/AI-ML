// Shared helpers for the governance gate tests: a Context over a fixture folder laid out like the repo
// (tests/fixtures/governance/<name>/governance/…, …/apps/web/content/…), with a fixed date and no git.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CHECKS } from "../../../scripts/governance/checks";
import { createContext, filesOnDisk, type ContextOptions } from "../../../scripts/governance/context";
import type { Check, Context, Finding } from "../../../scripts/governance/types";

export const FIXTURES = path.resolve(__dirname, "../../fixtures/governance");
export const TODAY = "2026-12-03";

/** Business values with nothing left to fill. */
export const FILLED_BUSINESS = { BRAND: "Fixture", DOMAIN: "fixture.test", SELLER_LEGAL_NAME: "Fixture Ltd" };
/** Business values as they are before the owner fills them. */
export const TODO_BUSINESS = {
  BRAND: "Fixture",
  DOMAIN: "todo-domain.example",
  SELLER_LEGAL_NAME: "[TODO: seller legal name]",
  SELLER_ADDRESS: "[TODO: seller business address]",
};

/**
 * A Context over `tests/fixtures/governance/<name>` (or any absolute folder). `files` replaces single files by
 * repo-relative path (null = the file does not exist), so one fixture can serve many cases.
 */
export function fixtureContext(
  name: string,
  overrides: ContextOptions & { files?: Record<string, string | null> } = {}
): Context {
  const { files = {}, ...options } = overrides;
  const repoRoot = path.isAbsolute(name) ? name : path.join(FIXTURES, name);
  const fromDisk = (absolute: string) => (fs.existsSync(absolute) ? fs.readFileSync(absolute, "utf8") : null);
  return createContext({
    repoRoot,
    today: TODAY,
    checkIds: CHECKS.map((check) => check.id),
    business: FILLED_BUSINESS,
    trackedFiles: () => filesOnDisk(repoRoot),
    git: () => {
      throw new Error("fixtures have no git");
    },
    readFile: (absolute) => {
      const rel = path.relative(repoRoot, absolute).split(path.sep).join("/");
      return rel in files ? files[rel] : fromDisk(absolute);
    },
    ...options,
  });
}

/** Runs one check and returns its findings. */
export const run = async (check: Check, ctx: Context): Promise<Finding[]> => check.run(ctx);

/** A copy of a fixture in a temp folder, for tests that write (baselines, --json). */
export function tempFixture(name: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "governance-"));
  fs.cpSync(path.join(FIXTURES, name), dir, { recursive: true });
  return dir;
}

/** A check with fixed findings, for runner tests. */
export function fakeCheck(id: string, findings: Omit<Finding, "check">[], options: Partial<Check> = {}): Check {
  return {
    id,
    area: "docs",
    title: `fake ${id}`,
    severity: "error",
    modes: ["pr", "release", "scheduled"],
    baseline: false,
    run: () => findings.map((f) => ({ ...f, check: id })),
    ...options,
  };
}
