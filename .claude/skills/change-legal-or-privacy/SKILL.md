---
name: change-legal-or-privacy
description: Use when changing a legal page, a consent text, a cookie or browser-storage key, a vendor, a retention period, the refund or renewal behaviour, or anything users were promised (Terms, Privacy, Refunds, Contact, pricing copy).
---

# Change a legal page, a promise or how personal data is handled

Background: `governance/README.md` (registers and checks) and `governance/CHECKLIST.md` steps 6, 7 and 9. The
legal texts were written to match the code and are not reviewed by counsel yet; treat every sentence as a promise.

1. **Find every place that says it.** One fact lives in up to three places, and all of them change in the same PR:

   | What changes                       | Register                                                                       | Code                                                                     | Page                                                      |
   | ---------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------ | --------------------------------------------------------- |
   | Cookie or browser-storage key      | `governance/data-inventory.yaml` `storage`                                     | where it is set (`setIn`)                                                | privacy §3 table, generated from the register             |
   | Table, personal-data column        | `governance/data-inventory.yaml` `tables`                                      | `apps/web/src/server/db/schema/`, `apps/web/src/features/jobs/retention.ts` | `apps/web/content/pages/legal/privacy.mdx` §6 |
   | Retention period                   | `governance/data-inventory.yaml`                                               | `RETENTION` in `apps/web/src/features/jobs/retention.ts`                 | `apps/web/content/pages/legal/privacy.mdx` §6             |
   | Vendor or third-party host         | `governance/vendors.yaml`                                                      | the CSP, the `fetch` or the script tag                                   | `apps/web/content/pages/legal/privacy.mdx` §4   |
   | Refund, renewal, cancellation rule | the refund rule in `apps/web/src/features/billing/AGENTS.md`                   | `apps/web/src/features/billing/guarantee.ts`, `apps/web/src/features/billing/state-machine.ts`    | `apps/web/content/pages/legal/refunds.mdx`, `apps/web/content/pages/legal/terms.mdx`, `apps/web/content/pages/pricing-faq.mdx` |
   | Business identity, prices, dates   | —                                                                              | `apps/web/src/config/business.ts`                                        | every page, through `{{KEY}}` placeholders                |
   | Consent wording                    | `governance/legal-versions.yaml` (when it names a page)                        | `apps/web/src/server/db/consent.ts`, `apps/web/src/features/billing/consent.ts`, `apps/web/src/features/newsletter/consent.ts` | the screen that asks for it |

2. **Page, register and code say the same thing.** Never change behaviour users were promised without changing the
   page in the same PR, and never change the page to promise what the code doesn't do. Write the page from the
   code, in plain words; if the code is wrong, fix the code (with a test) rather than soften the page.
   - Good: retention of `webhook_event` goes from 90 to 60 days in `RETENTION`, the inventory entry and privacy §6
   - Bad: a new analytics cookie in code, with the inventory and the privacy page "in a follow-up"

3. **Bump the version of a changed legal page** in both `governance/legal-versions.yaml` and
   `apps/web/src/config/legal-versions.ts` (G-PR-05 fails when they differ; G-PR-04 fails a release when a page
   changed without a bump). Consent texts that name a page carry its version through `legalRef()`, so the bump
   makes new consents record the new version. New consent wording gets a new consent version; never edit the text
   of an old one (`consent_log` rows point at it).

4. **Mind the notice period.** A material change to the Terms applies only after at least 14 days' notice by email
   or in the Service (Terms §15): say so in the PR and leave `effectiveDate` for the owner to set. A change that
   reduces what users get (shorter refund window, longer retention, a new vendor receiving their data) is material.

5. **What needs the owner, or a lawyer.** Agents draft; the owner decides. Ask the owner before you change: refund,
   renewal or cancellation policy wording; retention periods; the EU/UK withdrawal waiver; age and parental
   consent; the "no cookie banner" position; any value in `apps/web/src/config/business.ts`; accepting a vendor's
   terms or DPA (an owner-only task). Mark the PR "needs legal review" when the change touches consumer rights,
   consent or international transfers.

6. **Leave the draft notice alone.** While a business value a page uses is still TODO, the page shows the draft
   notice, is `noindex` and is left out of the sitemap (`apps/web/src/features/pages/draft.ts`). It goes away by
   itself once the values are filled; never hide it by hand.

7. **List every public sentence you added or changed** in the PR description, word for word.

8. **Verify:** `npm run check:governance` and `npm run check:governance -- --mode release` (G-PR-01 to G-PR-05,
   G-IP-06, G-CL-01), `npm run content-check -w web`, and `npm test` (the privacy table test
   `apps/web/src/features/pages/storage-table.test.tsx`, `apps/web/src/config/legal-versions.test.ts`, the retention
   and billing tests; `REQUIRE_DB=1` with Docker for the database ones).
