# Release review checklist

The manual review before anything merges into `main` or ships to production. It is the single source for any
agent or human: the agent wrappers (skills, commands) only say "follow `governance/CHECKLIST.md`". The automated
gate (step 1) catches what can be checked by a script; steps 2 to 10 are what it cannot judge. Work through every
step, then write the result block (step 11) into the PR description.

## 1. Run the gate

Run `npm run check:governance -- --mode release` from the repo root and paste the summary (the area table and the
PASS/FAIL line) into the PR. Every error must be fixed. A baselined finding needs a row in
`governance/risk-register.md`; a suppressed finding needs a reason a reviewer would accept.

## 2. Map the diff

List the diff with `git diff --stat origin/main...HEAD` and mark which areas it touches: identity, IP (content,
assets, logos, licences), claims, privacy (data, cookies, vendors, legal pages), security, ops (migrations, Worker
config, workflows), release (sections and features). Steps 3 to 10 apply only to the areas touched, but say so for
each one you skip.

## 3. Content originality

For each new or changed content file (`apps/web/content/**`, `apps/web/assets/**`):

- It is written in our own words.
- No passage of more than about 25 words is taken from a source.
- No figure's layout follows a paper, book or course figure, unless it is licensed and recorded in
  `apps/web/assets/LICENSES.yaml` and its sidecar.
- Sources appear only as citations (title, author, link), never as copied text.

## 4. Names and marks

- A new company or product claim is sourced, or says "publicly reported".
- No new logo without a verdict of `ok` in `governance/logo-verdicts.yaml`.
- No wording that implies affiliation, sponsorship or endorsement.

## 5. Claims

No outcome promises ("job-ready", "get hired"), invented numbers, success rates or social proof ("trusted by",
"used by engineers at"). The only guarantee is the 7-day money-back guarantee. `governance/claims.yaml` lists the
banned wording.

## 6. Personal data

Every new field, table, cookie, browser-storage key, vendor, third-party host or log of personal data is in
`governance/data-inventory.yaml` or `governance/vendors.yaml` and on the privacy page, with its purpose and
retention.

## 7. Money and email

Checkout, renewal, refund, cancellation and unsubscribe flows still match the Terms and Refunds pages (price,
renewal notice, the 7-day refund window, who the merchant of record is, one-click unsubscribe).

## 8. Security-sensitive paths

For every changed file under a path in `.github/CODEOWNERS`: read every changed line. Migrations are additive
(expand, then contract in a later release); no destructive SQL; API routes still go through `route()`.

## 9. Legal text

If a page under `apps/web/content/pages/legal/` changed: its version in `governance/legal-versions.yaml` is bumped
and its effective date set. A material change to the Terms needs 14 days' notice to subscribers before it applies (Terms §15).

## 10. Release state

No section, hub or feature listed in `governance/release-blocks.yaml` is released where its block forbids it. A
release PR changes one field (one section's or one feature's state in one environment) and nothing else.

## 11. Result block

Write this into the PR description:

```text
Governance review
Date:        YYYY-MM-DD
Commit:      <full SHA reviewed>
Gate:        check:governance --mode release: PASS | FAIL (<errors> errors, <warnings> warnings, <baselined> baselined)
Areas:       identity PASS | ip PASS | claims PASS | privacy PASS | security PASS | ops PASS | release PASS | docs PASS
             (write n/a for an area the diff does not touch, FAIL with the reason otherwise)
Open items:  <each follow-up with its task card or risk id, or "none">
Reviewer:    <name, or the agent and model>
```
