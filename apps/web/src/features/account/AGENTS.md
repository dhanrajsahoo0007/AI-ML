# features/account: the user's own data

The account overview, the JSON data export (GDPR art. 15/20, India DPDP) and account deletion. Pages:
`apps/web/src/app/account/page.tsx`, `apps/web/src/app/account/data/page.tsx` (dynamic, signed-in only). API:
`apps/web/src/app/api/account/` (`consent`, `export`, `delete`, `sessions`).

## Public API (`index.ts`)

- `accountOverview(db, userId)`: what `/account` shows (profile, plan, devices).
- `exportUserData(db, userId)`: every row the user owns, as JSON.
- `deleteAccount(db, userId, { hashSecret? })`: deletes the user; throws `LiveSubscriptionError` while a subscription
  is live, `PrivacyHashNotConfiguredError` (→ 503, nothing changed) without `PRIVACY_HASH_SECRET` in staging or
  production.
- `setSubscriptionCanceller(fn)`, `LiveSubscription`, `SubscriptionCanceller`: the hook billing registers.
- `describeDevice(userAgent)`: "Chrome on macOS" labels for the session list.
- Client islands by path: `account-actions.client.tsx`; `profile-menu.client.tsx`, the header's profile menu
  (session fetched only when opened), rendered by `apps/web/src/app/layout.tsx` and passed into `SiteHeader`.

## Data flow

Account pages call `withPageSession()` from `apps/web/src/features/auth/index.ts` (reads the database, no cookie
cache) and then these functions. Export and delete run through `route` with `auth: "user"` and the `account`
rate limit, and require `isFreshSession()` (signed in within 10 minutes), else 403 `reauth_required`.

## Invariants and gotchas

- **Every query is filtered by the signed-in user's id**; nothing else is ever selected. Keep it that way: no admin
  or cross-user reads here.
- Deletion relies on `ON DELETE CASCADE` for sessions, accounts, progress, bookmarks, practice ratings and stories,
  entitlement and customers. `payment` and `subscription` rows are billing records (privacy page §6: 8 years) and
  stay with `user_id` set to NULL; the live subscriptions cancelled at the provider are marked `cancelled` first.
  The retention job deletes them 8 years after their last change.
  A new user-owned table needs a cascade (or an explicit delete) and a line in the export.
- **Consent and newsletter suppression outlive the account without the identity** (T-045, privacy page §6): before
  the user row goes, `consent_log` rows get `subject_hash` (HMAC of the email, `apps/web/src/server/db/email-hash.ts`)
  and `subject_deleted_at`; linked newsletter subscriptions are unsubscribed (withdrawal row), their email replaced by
  `email_hash`, and queued so the list sync deletes the Resend contact. The FKs then set `user_id` to NULL. A check
  constraint refuses a consent row with no subject, so a raw `DELETE FROM "user"` fails while consent rows exist:
  always delete through `deleteAccount`. The retention job deletes the consent rows 3 years later.
- The export includes the newsletter consents of linked subscriptions as well as the account's own, and the
  account's refund and withdrawal requests (`billing.refundRequests`).
- **Refund requests outlive the account without the identity** (T-044): `deleteAccount` clears `refund_request.note`
  and closes a request still open (so its retention starts), then the FK sets `user_id` to NULL; the retention job
  deletes the row 3 years after it was closed.
- The deletion itself is written to `audit_log` without personal data.
- **Live subscriptions are cancelled at the provider first** by the canceller billing registers with
  `setSubscriptionCanceller` (`apps/web/src/features/billing/register.ts`); without a configured provider it refuses,
  so a live subscription blocks deletion and nobody is deleted while still being charged.
- Delete needs the typed confirmation body `{ confirm: "DELETE" }`; the auth cookies are cleared on success.
- These pages are dynamic and the only non-API code allowed to touch the database (golden rule 1).

## Extend it

Adding a table that holds user data: add it to `exportUserData`, make sure `deleteAccount` removes or anonymises it,
and extend `account.test.ts`. New account action: an API route under `apps/web/src/app/api/account/` using `route`.

## Tests

`account.test.ts` (DB-backed: export, delete, cascade), `device.test.ts`; E2E `apps/web/tests/e2e/account.spec.ts`
(export, re-auth after 10 minutes, delete).
