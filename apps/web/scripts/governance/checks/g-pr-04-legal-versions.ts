// G-PR-04 (release mode): a legal page that differs from origin/main has a new version in
// governance/legal-versions.yaml. Compares the working tree with origin/main (CI checks out with fetch-depth 0). A
// page or register that is not on origin/main yet has nothing to compare with, so it passes.
import yaml from "js-yaml";
import { escapeRegExp, finding, lineOf, type Check, type Finding } from "../types";

const REGISTER = "governance/legal-versions.yaml";
const BASE = "origin/main";

const check: Check = {
  id: "G-PR-04",
  area: "privacy",
  title: "A changed legal page has a new version",
  severity: "error",
  modes: ["release"],
  baseline: false,
  run(ctx) {
    const versions = ctx.registers.legalVersions;
    if (!versions) return [];
    const legalDir = `${ctx.appDir}/content/pages/legal`;

    let changed: string[];
    try {
      changed = ctx
        .git(["diff", "--name-only", BASE, "--", legalDir])
        .split("\n")
        .filter((f) => f.endsWith(".mdx"));
    } catch (error) {
      return [
        finding(check, {
          key: "no-base",
          message: `cannot compare the legal pages with ${BASE}: ${(error as Error).message.split("\n")[0]}`,
          fix: `Fetch main first (git fetch origin main; in CI check out with fetch-depth: 0)`,
        }),
      ];
    }
    if (changed.length === 0) return [];

    let before: Record<string, { file?: string; version?: string }> = {};
    try {
      const text = ctx.git(["show", `${BASE}:${REGISTER}`]);
      before = (yaml.load(text, { schema: yaml.CORE_SCHEMA }) ?? {}) as typeof before;
    } catch {
      before = {}; // the register is not on main yet: every version is new
    }

    const registerText = ctx.read(REGISTER);
    const findings: Finding[] = [];
    for (const file of changed) {
      const entry = Object.entries(versions).find(([, v]) => v.file === file);
      if (!entry) {
        if (!ctx.exists(file)) continue; // deleted page
        findings.push(
          finding(check, {
            key: `${file}/unlisted`,
            file,
            message: `${file} changed since ${BASE} but has no entry in ${REGISTER}`,
            fix: `Add an entry for it to ${REGISTER} with a version and effectiveDate`,
          })
        );
        continue;
      }
      const [key, now] = entry;
      const old = Object.values(before).find((v) => v?.file === file);
      if (!old || old.version !== now.version) continue;
      findings.push(
        finding(check, {
          key: `${file}/version`,
          file: REGISTER,
          line: lineOf(registerText, new RegExp(`^${escapeRegExp(key)}\\s*:`)),
          message: `${file} changed since ${BASE}, but its version in ${REGISTER} is still ${now.version}`,
          fix: `Give ${key} a new version (and effectiveDate when it is published); a material change to the Terms needs 14 days' notice to subscribers (Terms §15)`,
        })
      );
    }
    return findings;
  },
};

export default check;
