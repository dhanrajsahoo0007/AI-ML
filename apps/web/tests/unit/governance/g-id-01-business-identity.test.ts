import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-id-01-business-identity";
import { fixtureContext, run, TODO_BUSINESS } from "./helpers";

describe("G-ID-01 business identity", () => {
  it("passes when every business value is filled, even in release mode with the paywall on", async () => {
    expect(await run(check, fixtureContext("fail", { mode: "release" }))).toEqual([]);
  });

  it("warns in pr mode about TODO values and the .example domain, with the line in business.ts", async () => {
    const findings = await run(check, fixtureContext("fail", { business: TODO_BUSINESS }));
    expect(findings.map((f) => [f.key, f.severity, f.line])).toEqual([
      ["business/SELLER_LEGAL_NAME", "warn", 7],
      ["business/SELLER_ADDRESS", "warn", 9],
      ["business/DOMAIN", "warn", 2],
    ]);
  });

  it("fails in release mode when the paywall or the newsletter is on in production", async () => {
    const findings = await run(check, fixtureContext("fail", { business: TODO_BUSINESS, mode: "release" }));
    expect(findings).toHaveLength(3);
    for (const f of findings) {
      expect(f.severity).toBe("error");
      expect(f.message).toMatch(/the paywall .* and the newsletter .* is on in production/);
    }
  });

  it("only warns in release mode while nothing that sells or mails is on in production", async () => {
    const findings = await run(check, fixtureContext("pass", { business: TODO_BUSINESS, mode: "release" }));
    expect(findings.map((f) => f.severity)).toEqual(["warn", "warn", "warn"]);
  });
});
