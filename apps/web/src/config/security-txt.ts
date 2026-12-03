import { business } from "./business";

// public/.well-known/security.txt (RFC 9116), generated from business.ts so the contact address and the expiry live
// in one place (governance T-063). Write it with `npm run security-txt -w web`; tests/unit/security-txt.test.ts
// fails when the committed file differs. G-SEC-02 checks the Expires line against the calendar.

const PLACEHOLDER_DOMAIN = business.DOMAIN.endsWith(".example");

export function securityTxt(): string {
  const lines = [
    "# Security contact for TokensToScale (RFC 9116). Responsible-disclosure policy: /security",
    "#",
    "# Generated from apps/web/src/config/business.ts by `npm run security-txt -w web`. Do not edit by hand.",
    ...(PLACEHOLDER_DOMAIN
      ? [
          "# Before launch: set business.DOMAIN, point SECURITY_CONTACT_EMAIL at the security@ mailbox and regenerate;",
          "# Canonical and Policy are written once the domain is real.",
        ]
      : []),
    `Contact: mailto:${business.SECURITY_CONTACT_EMAIL}`,
    `Expires: ${business.SECURITY_TXT_EXPIRES_ISO8601}`,
    "Preferred-Languages: en",
    ...(PLACEHOLDER_DOMAIN
      ? []
      : [
          `Canonical: https://${business.DOMAIN}/.well-known/security.txt`,
          `Policy: https://${business.DOMAIN}/security`,
        ]),
  ];
  return `${lines.join("\n")}\n`;
}
