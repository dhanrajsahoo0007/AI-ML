# Governance plan: progress

Implementation log of the governance plan (`SYSTEM-DESIGN/plans/governance-plan.md`, outside this repo). After each
task card: one line under "Done" with the card id, commit or PR, date and anything left for the owner.

## Waiting on owner

Owner tasks from the plan (sections 6 and 7.1). Agents never do these; they are listed so nothing waits silently.

- [ ] **O-1** Make the GitHub repo private; then check the visibility of the related repos. Previously public
      content may be cached elsewhere (risk R-10).
- [ ] **O-2** Buy the domain (`tokenstoscale.com` at least); auto-renew on; registrar lock on.
- [ ] **O-3** Passkey or hardware-key 2FA on GitHub, Google, Cloudflare, Neon, Dodo, Resend, Sentry and the
      registrar; recovery codes in a password manager and one sealed paper copy.
- [ ] **O-4** After T-005 merges: apply the rulesets and create the `production` environment. Check that the GitHub
      plan supports rulesets on a private repo and the Actions minutes one CI run uses.
- [ ] **O-5** Fill `apps/web/src/config/business.ts`: seller legal name, a business address that is not a home
      address, prices, effective date, vendor regions (G-ID-01 lists what is still TODO).
- [ ] **O-6** Choose the seller entity; GST registration and LUT for exports, FIRA, FEMA purpose code, business bank
      account (CA).
- [ ] **O-7** Dodo Payments approval, including the 7-day refund policy and the EU withdrawal function; choose a
      standby provider.
- [ ] **O-8** Trademark search, then file "TokensToScale" in India (Class 41; consider 9 and 42); use ™ meanwhile
      (lawyer).
- [ ] **O-9** Google OAuth consent screen and brand verification on the real domain.
- [ ] **O-10** Accept and record each vendor's data-processing and acceptable-use terms in
      `governance/vendors.yaml` (the `TODO(owner)` fields).
- [ ] **O-11** One fixed-fee legal review: Terms, Privacy, Refunds, the "publicly reported questions" model, the logo
      policy, whether an EU/UK representative is needed (lawyer).
- [ ] **O-12** SPF, DKIM and DMARC on the domain and the `news.` subdomain; verify the domain in Resend.
- [ ] **O-13** Keep logs: data requests (answer within 30 days), refunds, takedowns, incidents
      (`governance/incident-log.md`).
- [ ] **O-14** Optional once revenue starts: cyber and professional-liability insurance.

## Done

- **T-010 Registers** (branch `feature/governance-gate`, 2026-12-03): every file in `governance/` except
  `logo-verdicts.yaml` (created by T-002 on another branch; its schema is in place and its absence is a warning).
  `/governance/` and `/apps/web/scripts/governance/` added to `.github/CODEOWNERS` and its test. Owner: the
  `TODO(owner)` fields in `vendors.yaml` (O-10) and the domain renewal date in `calendar.yaml` (O-2).
  `data-inventory.yaml` records six policy gaps between the privacy page and the code (`consent_log`,
  `subscription`, `customer`, `newsletter_subscriber`, `webhook_event`, `audit_log` notes); they are for T-045.
- **T-011 Check framework** (branch `feature/governance-gate`, 2026-12-03): `npm run check:governance` with
  `--mode`, `--only`, `--json`, `--update-baseline` / `--allow-grow`, inline `governance-allow`, the job summary
  and unit tests for the CLI and baselines.
- **T-012 Identity and release checks** (branch `feature/governance-gate`, 2026-12-03): G-ID-01, G-REL-01,
  G-DOC-01, G-DOC-02, plus G-DOC-00 (register schemas). Each has a passing and a failing fixture test.
  Release blocks also accept `feature:<name>` targets, so the paywall block from plan 8.3 is enforced by G-REL-01
  as well as G-ID-01.
