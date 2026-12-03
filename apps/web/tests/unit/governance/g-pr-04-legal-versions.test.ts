import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-pr-04-legal-versions";
import { run, virtualContext } from "./helpers";

const versions = (terms: string) => `terms:
  file: apps/web/content/pages/legal/terms.mdx
  version: ${terms}
  effectiveDate: null
privacy:
  file: apps/web/content/pages/legal/privacy.mdx
  version: v1
  effectiveDate: null
`;
const files = (terms: string) => ({
  "governance/legal-versions.yaml": versions(terms),
  "apps/web/content/pages/legal/terms.mdx": "Terms\n",
  "apps/web/content/pages/legal/privacy.mdx": "Privacy\n",
  "apps/web/content/pages/legal/cookies.mdx": "Cookies\n",
});
/** git with origin/main holding version v1 of everything, and `changed` legal pages differing from it. */
const git = (changed: string[]) => (args: string[]) => {
  if (args[0] === "diff") return changed.map((p) => `apps/web/content/pages/legal/${p}`).join("\n");
  if (args[0] === "show") return versions("v1");
  throw new Error(`unexpected git ${args.join(" ")}`);
};

describe("G-PR-04 legal versions", () => {
  it("runs in release mode only", () => {
    expect(check.modes).toEqual(["release"]);
  });

  it("passes when every changed legal page has a new version", async () => {
    const ctx = virtualContext(files("v2"), { mode: "release", git: git(["terms.mdx"]) });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails for a changed page whose version is unchanged, and for a changed page with no entry", async () => {
    const ctx = virtualContext(files("v1"), { mode: "release", git: git(["terms.mdx", "cookies.mdx"]) });
    const findings = await run(check, ctx);
    expect(findings.map((f) => [f.key, f.file, f.line])).toEqual([
      ["apps/web/content/pages/legal/terms.mdx/version", "governance/legal-versions.yaml", 1],
      ["apps/web/content/pages/legal/cookies.mdx/unlisted", "apps/web/content/pages/legal/cookies.mdx", undefined],
    ]);
    // The notice period it quotes is the Terms' own (§15: 14 days).
    expect(findings[0]!.fix).toContain("14 days' notice");
  });

  it("fails when there is no origin/main to compare with", async () => {
    const findings = await run(check, virtualContext(files("v2"), { mode: "release" }));
    expect(findings.map((f) => f.key)).toEqual(["no-base"]);
  });
});
