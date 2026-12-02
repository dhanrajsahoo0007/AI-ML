# Threat model

**Status: stub.** Written in full in T-063. Until then this file only records what exists and where to look.

What the full version will cover: assets (accounts, premium content, payment records, the owner's accounts and
secrets), entry points (public pages, `/api/*` routes, webhooks, sign-in, the newsletter, CI and deploys), the
threats against each, and the control that answers each threat.

Controls that already exist (see root `AGENTS.md` and `.github/CODEOWNERS` for details):

- Every API route goes through `route()` in `apps/web/src/server/http.ts` (zod body, auth level, Origin check,
  named rate limit, uniform errors).
- Premium content is decided on the server; the edge gate and entitlement cookie live in `apps/web/src/middleware.ts`
  and `apps/web/src/server/edge/entitlement.ts`.
- Payment webhooks are signature-checked; billing, auth, entitlements and the database layer need a code-owner review.
- CI runs secret, dependency and static-analysis scans; deploys go through a canary with automatic rollback.

Known gaps are tracked in `governance/risk-register.md`.
