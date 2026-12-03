import { renderToStaticMarkup } from "react-dom/server";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { business } from "@/config/business";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { SiteFooter } from "./site-footer";

// The footer is on every page, so what it claims is claimed everywhere (governance T-003, T-004).
describe("SiteFooter", () => {
  const html = renderToStaticMarkup(<SiteFooter />);
  const text = html.replace(/<[^>]+>/g, "");

  it("states that named products and companies are others' trademarks and imply no affiliation", () => {
    expect(text).toContain(
      `Product and company names are trademarks of their respective owners. ${business.BRAND} is not affiliated with, sponsored by or endorsed by any company named on this site.`
    );
  });

  it("promises no outcome in its tagline", () => {
    expect(text).toContain("From first principles to production AI systems.");
    expect(text).not.toMatch(/job-ready|guarantee[ds]? (a |an )?(job|offer|interview)/i);
  });

  it("links the accessibility statement (T-048) and the legal pages", () => {
    for (const href of ["/accessibility", "/legal/terms", "/legal/privacy", "/legal/refunds"]) {
      expect(html).toContain(`href="${href}"`);
    }
  });

  it("keeps the copyright line and the merchant-of-record notice", () => {
    expect(text).toContain(`${business.BRAND}. All rights reserved.`);
    expect(text).toContain("Merchant of Record");
  });
});
