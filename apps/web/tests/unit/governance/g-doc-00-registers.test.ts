import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-doc-00-registers";
import { fixtureContext, run } from "./helpers";

describe("G-DOC-00 registers", () => {
  it("passes when every register exists and matches its schema", async () => {
    expect(await run(check, fixtureContext("pass"))).toEqual([]);
  });

  it("fails on a missing register, a schema error and a bad pattern; a missing logo-verdicts.yaml is a warning", async () => {
    const findings = await run(check, fixtureContext("fail"));
    const byKey = Object.fromEntries(findings.map((f) => [f.key, f]));

    expect(byKey["governance/logo-verdicts.yaml#missing"].severity).toBe("warn");
    expect(byKey["governance/calendar.yaml#missing"].severity).toBe("error");
    expect(byKey["governance/vendors.yaml#0.role"].severity).toBe("error");
    expect(findings.some((f) => f.file === "governance/vendors.yaml" && /website/.test(f.message))).toBe(true);
    expect(byKey["governance/claims.yaml#banned.0.pattern"].message).toMatch(/valid regular expression/);
    expect(byKey["governance/legal-versions.yaml#terms.effectiveDate"].message).toMatch(/YYYY-MM-DD/);
    // The good registers of the failing fixture stay quiet.
    expect(findings.some((f) => f.file === "governance/release-blocks.yaml")).toBe(false);
  });

  it("reports a YAML syntax error with its line", async () => {
    const ctx = fixtureContext("pass", { files: { "governance/claims.yaml": "scan: [a\nbanned: []\n" } });
    const [f] = await run(check, ctx);
    expect(f).toMatchObject({ key: "governance/claims.yaml#file", severity: "error" });
    expect(f.line).toBeGreaterThan(0);
  });

  it("gives risk-table schema errors the row's line", async () => {
    const table = "| ID | Risk | Owner | Status | Why | Review by |\n| --- | --- | --- | --- | --- | --- |\n";
    const ctx = fixtureContext("pass", {
      files: { "governance/risk-register.md": `${table}| R-01 | A risk | me | maybe | Why | 2027-01-01 |\n` },
    });
    const [f] = await run(check, ctx);
    expect(f).toMatchObject({ key: "governance/risk-register.md#0.status", line: 3 });
  });

  it("fails when the risk table is missing", async () => {
    const ctx = fixtureContext("pass", { files: { "governance/risk-register.md": "# Risks\n\nNo table.\n" } });
    const [f] = await run(check, ctx);
    expect(f.message).toMatch(/no table with the columns/);
  });
});
