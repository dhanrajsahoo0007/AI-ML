import { describe, expect, it } from "vitest";
import { checkoutConsents } from "@/features/billing/consent";
import { CONSENT_VERSIONS } from "@/server/db/consent";
import { LEGAL_VERSIONS, legalRef } from "./legal-versions";

// Governance review B5: a consent text that refers to a legal page records that page's version.
describe("consent text versions name the legal page versions", () => {
  const PAGES = [
    [/Terms of Service/, "terms"],
    [/Privacy Policy/, "privacy"],
    [/refund policy/i, "refunds"],
  ] as const;

  it("every checkout box that names a legal page carries its version", () => {
    for (const box of checkoutConsents("pro_monthly", "$9")) {
      for (const [mention, page] of PAGES) {
        if (mention.test(box.text)) expect(box.version).toContain(`/${legalRef(page)}`);
      }
    }
    const terms = checkoutConsents("pro_yearly", null).find((c) => c.key === "terms")!;
    expect(terms.version).toBe(
      `checkout-terms-2026-11/terms-${LEGAL_VERSIONS.terms}/privacy-${LEGAL_VERSIONS.privacy}`
    );
  });

  it("the sign-up statement's versions carry the Terms and Privacy Policy versions", () => {
    expect(CONSENT_VERSIONS.signup_terms).toBe(`signup-terms-2026-12/terms-${LEGAL_VERSIONS.terms}`);
    expect(CONSENT_VERSIONS.signup_privacy).toBe(`signup-privacy-2026-12/privacy-${LEGAL_VERSIONS.privacy}`);
  });

  it("versions stay short and plain", () => {
    for (const v of Object.values(LEGAL_VERSIONS)) expect(v).toMatch(/^[0-9a-z-]{1,40}$/);
  });
});
