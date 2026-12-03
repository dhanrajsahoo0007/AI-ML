import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-pr-05-legal-versions-code";
import { run, virtualContext } from "./helpers";

const register = `terms:
  file: apps/web/content/pages/legal/terms.mdx
  version: v2
  effectiveDate: null
privacy:
  file: apps/web/content/pages/legal/privacy.mdx
  version: v1
  effectiveDate: null
`;
const code = (entries: string) => `export const LEGAL_VERSIONS = {
${entries}
} as const;
`;
const files = (entries: string | null) => ({
  "governance/legal-versions.yaml": register,
  ...(entries === null ? {} : { "apps/web/src/config/legal-versions.ts": code(entries) }),
});

describe("G-PR-05 legal versions in code", () => {
  it("runs in every mode", () => {
    expect(check.modes).toEqual(["pr", "release", "scheduled"]);
  });

  it("passes when code and register agree", async () => {
    const ctx = virtualContext(files(`  privacy: "v1",\n  terms: "v2",`));
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for a different, a missing and an extra version", async () => {
    const ctx = virtualContext(files(`  terms: "v1",\n  cookies: "v1",`));
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.file, f.line])).toEqual([
      ["terms/version", "apps/web/src/config/legal-versions.ts", 2],
      ["privacy/version", "apps/web/src/config/legal-versions.ts", undefined],
      ["cookies/unlisted", "governance/legal-versions.yaml", undefined],
    ]);
  });

  it("fails when the code file is missing", async () => {
    const findings = await run(check, virtualContext(files(null)));
    expect(findings.map((f) => f.key)).toEqual(["missing"]);
  });
});
