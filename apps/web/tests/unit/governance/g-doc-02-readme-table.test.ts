import { describe, expect, it } from "vitest";
import { CHECKS } from "../../../scripts/governance/checks";
import check from "../../../scripts/governance/checks/g-doc-02-readme-table";
import { fixtureContext, run } from "./helpers";

describe("G-DOC-02 README check table", () => {
  it("passes when the table lists exactly the registered checks (ids may be in backticks)", async () => {
    expect(await run(check, fixtureContext("pass"))).toEqual([]);
  });

  it("fails for a registered check without a row and a row without a check", async () => {
    const findings = await run(check, fixtureContext("fail"));
    expect(findings.map((f) => f.key)).toEqual(["readme/missing/G-DOC-01", "readme/unknown/G-XX-99"]);
    expect(findings[1].line).toBe(12);
  });

  it("fails when the README is missing", async () => {
    const findings = await run(check, fixtureContext("pass", { files: { "governance/README.md": null } }));
    expect(findings.map((f) => f.key)).toEqual(["readme/missing"]);
  });

  it("covers every check in CHECKS (the real registry)", () => {
    expect(new Set(CHECKS.map((c) => c.id)).size).toBe(CHECKS.length);
  });
});
