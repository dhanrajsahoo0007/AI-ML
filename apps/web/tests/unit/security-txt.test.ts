import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { business } from "../../src/config/business";
import { securityTxt } from "../../src/config/security-txt";

// Governance T-063: security.txt is generated from business.ts, so the contact address is one config value.

const file = path.resolve(__dirname, "../../public/.well-known/security.txt");

describe("public/.well-known/security.txt", () => {
  it("is the generated file (run `npm run security-txt -w web` after changing business.ts)", () => {
    expect(fs.readFileSync(file, "utf8")).toBe(securityTxt());
  });

  it("names the configured contact and expiry (RFC 9116)", () => {
    const text = securityTxt();
    expect(text).toMatch(new RegExp(`^Contact: mailto:${business.SECURITY_CONTACT_EMAIL.replace(/\./g, "\\.")}$`, "m"));
    expect(text).toMatch(new RegExp(`^Expires: ${business.SECURITY_TXT_EXPIRES_ISO8601}$`, "m"));
    // No Canonical or Policy URL on the placeholder domain.
    if (business.DOMAIN.endsWith(".example")) expect(text).not.toMatch(/^(Canonical|Policy):/m);
  });
});
