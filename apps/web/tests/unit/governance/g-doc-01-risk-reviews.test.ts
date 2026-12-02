import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-doc-01-risk-reviews";
import { fixtureContext, run } from "./helpers";

describe("G-DOC-01 risk reviews", () => {
  it("passes when no open or accepted risk is past its review date (a review due today is not late)", async () => {
    expect(await run(check, fixtureContext("pass", { mode: "release" }))).toEqual([]);
  });

  it("warns in pr mode about overdue open and accepted risks, never about closed ones", async () => {
    const findings = await run(check, fixtureContext("fail"));
    expect(findings.map((f) => [f.key, f.severity, f.line])).toEqual([
      ["risk/R-01", "warn", 6],
      ["risk/R-02", "warn", 7],
    ]);
  });

  it("fails in release mode", async () => {
    const findings = await run(check, fixtureContext("fail", { mode: "release" }));
    expect(findings.map((f) => f.severity)).toEqual(["error", "error"]);
  });
});
