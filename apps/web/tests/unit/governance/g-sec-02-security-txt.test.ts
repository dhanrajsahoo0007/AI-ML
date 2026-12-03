import { describe, expect, it } from "vitest";
import check from "../../../scripts/governance/checks/g-sec-02-security-txt";
import { FILLED_BUSINESS, run, virtualContext } from "./helpers";

const FILE = "apps/web/public/.well-known/security.txt";
const txt = (expires: string) => `Contact: mailto:security@fixture.test\nExpires: ${expires}\n`;
const business = (expires: string) => ({ ...FILLED_BUSINESS, SECURITY_TXT_EXPIRES_ISO8601: expires });

describe("G-SEC-02 security.txt", () => {
  it("passes when Expires matches business.ts and is more than 60 days away", async () => {
    const ctx = virtualContext({ [FILE]: txt("2027-06-01T00:00:00Z") }, { business: business("2027-06-01T00:00:00Z") });
    expect(await run(check, ctx)).toEqual([]);
  });

  it("fails when Expires differs from business.ts or has passed, and warns 60 days ahead", async () => {
    const mismatch = virtualContext(
      { [FILE]: txt("2027-06-01T00:00:00Z") },
      { business: business("2027-07-01T00:00:00Z") }
    );
    expect((await run(check, mismatch)).map((f) => [f.key, f.severity, f.line])).toEqual([["mismatch", "error", 2]]);

    const soon = virtualContext(
      { [FILE]: txt("2027-01-15T00:00:00Z") },
      { business: business("2027-01-15T00:00:00Z") }
    );
    expect((await run(check, soon)).map((f) => [f.key, f.severity])).toEqual([["expiring", "warn"]]);

    const gone = virtualContext(
      { [FILE]: txt("2026-11-01T00:00:00Z") },
      { business: business("2026-11-01T00:00:00Z") }
    );
    expect((await run(check, gone)).map((f) => [f.key, f.severity])).toEqual([["expired", "error"]]);

    const none = virtualContext(
      { [FILE]: "Contact: mailto:a@b.test\n" },
      { business: business("2027-06-01T00:00:00Z") }
    );
    expect((await run(check, none)).map((f) => f.key)).toEqual(["no-expires"]);
  });
});
