import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-rel-01-release-blocks";
import { fixtureContext, run } from "./helpers";

describe("G-REL-01 release blocks", () => {
  it("passes when every blocked section, hub and feature is off where its block forbids it", async () => {
    expect(await run(check, fixtureContext("pass"))).toEqual([]);
  });

  it("fails for each released target and each target that does not exist", async () => {
    const findings = await run(check, fixtureContext("fail"));
    expect(findings.map((f) => f.key).sort()).toEqual(
      [
        "puzzles/staging",
        "puzzles/production",
        "alpha/drafts/production",
        "letters/production",
        "feature:paywall/production",
        "ghost/unknown",
        "alpha/missing/unknown",
        "feature:nothing/unknown",
      ].sort()
    );
    const puzzles = findings.find((f) => f.key === "puzzles/production")!;
    expect(puzzles).toMatchObject({ file: "apps/web/content/sections.yaml", severity: "error" });
    expect(puzzles.message).toMatch(/puzzles is hidden in production/);
    expect(puzzles.line).toBe(12);
    expect(findings.find((f) => f.key === "feature:paywall/production")).toMatchObject({
      file: "apps/web/content/features.yaml",
      line: 1,
    });
    expect(findings.find((f) => f.key === "ghost/unknown")).toMatchObject({ file: "governance/release-blocks.yaml" });
  });

  it("is silent when the register is broken (G-DOC-00 reports that)", async () => {
    const ctx = fixtureContext("fail", { files: { "governance/release-blocks.yaml": "- target: 1\n" } });
    expect(await run(check, ctx)).toEqual([]);
  });
});
