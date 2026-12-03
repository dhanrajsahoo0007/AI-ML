import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-cl-01-claims";
import { run, virtualContext } from "./helpers";

const claims = (allowed = "[]") => `scan:
  - apps/web/src/app/pricing/**
  - apps/web/content/pages/**
banned:
  - { pattern: "(?i)job[- ]ready", why: "Outcome promise" }
  - pattern: "(?i)guarantee(d)?"
    why: "Only the money-back guarantee"
    allowNear: "(?i)money-back"
  - { pattern: "(?i)endorsed", why: "Implies affiliation" }
allowed: ${allowed}
`;
const files = {
  "apps/web/src/app/pricing/page.tsx": "<p>7-day money-back guarantee</p>\n",
  "apps/web/content/pages/legal/terms.mdx": "We are not endorsed by any company.\n",
  // Not scanned.
  "apps/web/content/rag/intro.mdx": "Get job-ready fast.\n",
};

describe("G-CL-01 claims", () => {
  it("passes when matches are near their allowNear pattern or reviewed in allowed", async () => {
    const allowed = `\n  - { file: apps/web/content/pages/legal/terms.mdx, phrase: "not endorsed by", reason: "Disclaimer" }`;
    expect(await run(check, virtualContext({ ...files, "governance/claims.yaml": claims(allowed) }))).toEqual([]);
  });

  it("fails for each banned phrase in a scanned file", async () => {
    const ctx = virtualContext({
      ...files,
      "apps/web/src/app/pricing/plans.tsx": "<p>Be job-ready, guaranteed.</p>\n",
      "governance/claims.yaml": claims(),
    });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.line])).toEqual([
      ["apps/web/content/pages/legal/terms.mdx:endorsed", 1],
      ["apps/web/src/app/pricing/plans.tsx:job-ready", 1],
      ["apps/web/src/app/pricing/plans.tsx:guaranteed", 1],
    ]);
  });
});
