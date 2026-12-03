// The version of each legal page, the one source in code (governance review B5). Every consent text that refers to a
// legal page carries that page's version in its own text version (server/db/consent.ts, features/billing/consent.ts),
// so a consent row says which Terms, Privacy Policy or Refund Policy was agreed to.
//
// Must equal `version` in governance/legal-versions.yaml: governance check G-PR-05 fails when they differ. Bump both
// when a legal page changes (G-PR-04 enforces the bump before a release). Keep one `key: "version",` per line; the
// check reads this file as text.
export const LEGAL_VERSIONS = {
  attributions: "2026-12-draft-2",
  copyright: "2026-12-draft",
  privacy: "2026-12-draft-4",
  refunds: "2026-12-draft-3",
  terms: "2026-12-draft-2",
} as const;

export type LegalPage = keyof typeof LEGAL_VERSIONS;

/** `terms-2026-12-draft-2`: how a consent text version names the page version it refers to. */
export const legalRef = (page: LegalPage) => `${page}-${LEGAL_VERSIONS[page]}`;
