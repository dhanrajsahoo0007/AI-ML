# features/billing: subscriptions, payments, refunds (Dodo Payments as merchant of record)

Checkout, the provider webhooks, the billing state machine, reconciliation, renewal reminders, refund requests and
the cancellations at the provider after a refund. Code-owner review required (`.github/CODEOWNERS`). Server-only
except the client islands, which are imported by path.

## Public API (`index.ts`)

- `processBillingEvent(db, provider, event, now?)` (`apply.ts`): one verified, parsed webhook event, applied in one
  transaction (idempotent on `webhook_event`).
- `cancelRevokedSubscriptions(db, provider, options)` (`cancellation.ts`): the provider call after a refund or lost
  dispute revoked a subscription; retried by the scheduled jobs (`apps/web/src/features/jobs/scheduled.ts`).
- `startCheckout`, `portalCustomer`, `requestCountry` (`checkout.ts`); `checkoutConsents` (`consent.ts`);
  `checkoutSummary` (`checkout-summary.ts`); `billingOverview` (`overview.ts`); `createRefundRequest`,
  `notifyRefundRequest` (`refund-request.ts`); `listRefundRequests`, `refundRequestDetail`, `closeRefundRequest`
  (`refund-admin.ts`): the admin screen `/admin/refunds` and `POST /api/admin/refund-requests` (admin, fresh sign-in,
  the `refund` limit). Closing records the decision and an `admin.refund_request_closed` audit row; it never issues
  a refund, cancels or emails.
- `refund-notify.ts` (no `server-only`; the scheduled jobs import it): `sendRefundRequestEmails()` builds the notice
  and receipt from the database; `retryRefundRequestNotifications()` is the hourly job `billing.refund-notifications`
  that retries a failed notification (15 minutes doubling, at most 12 hours apart, `REFUND_NOTIFY_MAX_ATTEMPTS` = 8
  tries, then counted as `givenUp` and logged for the owner).
- `reconcile(db, provider, now)` (`reconcile.ts`) and `sendRenewalReminders(db, sender, options)` (`reminders.ts`)
  are run by the scheduled jobs.
- Pure: `state-machine.ts` (subscription transitions, payment statuses, the refund rule below), `guarantee.ts`
  (the 7-day money-back guarantee), `plans.ts`.
- `register.ts` registers the provider-backed canceller with `apps/web/src/features/account/` (account deletion).

## The refund rule (governance review A1b)

A refund or a lost dispute is decided once, when the payment's status changes (`settleMoneyBack` in `apply.ts`,
`accessAfterMoneyBack` and `coveredByAnotherPayment` in `state-machine.ts`):

- **A lost dispute always ends access** and cancels the subscription at the provider.
- **A partial refund never ends access** and cancels nothing.
- **A full refund ends access and cancels the subscription only when no other payment of the same subscription
  still pays for the same period.** Another payment covers the period when it is succeeded, partially refunded or a
  dispute we won, and was stored no more than `SAME_PERIOD_WINDOW_DAYS` (7) days before the refunded one, or at any
  time after it. So refunding a duplicate charge, or last period's payment after a renewal, keeps Pro.
- Payments store no billing period, so the 7-day window is the proxy for "same period": the shortest plan is a
  month, so two charges less than 7 days apart are for the same period, and a renewal is never that close to the
  charge before it. The time is `payment.created_at` (when we stored the payment).
- **The guarantee is used up only by a refund that ended access** (`guarantee.ts`, same rule): a partial refund,
  or the full refund of a duplicate charge or of an earlier period's payment, leaves the 7-day guarantee available.
- Keeping access is written to `audit_log` as `billing.refund_access_kept` with the reason (`partial_refund`,
  `covered_by_another_payment`); ending it as `billing.access_revoked`.
- `apps/web/content/pages/legal/refunds.mdx` and `apps/web/content/pages/legal/terms.mdx` describe exactly this:
  change them together (with a version bump in `governance/legal-versions.yaml` and
  `apps/web/src/config/legal-versions.ts`, which the checkout consent versions include).

## Invariants and gotchas

- **Payments can arrive before their subscription.** The payment keeps the provider's subscription id
  (`payment.provider_subscription_id`); the subscription snapshot back-fills `payment.subscription_id` and, if such
  a payment was already refunded or lost, revokes the subscription then. Payment and subscription events of one
  subscription share an advisory lock, so concurrent delivery can't leave the link empty.
- A revocation with no subscription known at all (payments stored before that column) revokes the user's live
  subscriptions at that provider.
- A revoked subscription never grants Pro again (`access_revoked_at`), whatever the provider later reports.
- The provider cancel never runs inside the webhook transaction and never undoes a revocation; failures are kept on
  the row and retried with a backoff.
- **Subscriptions outlive the account** (privacy page: billing records kept 8 years): `subscription.user_id` is set
  to NULL on deletion, so every reader must accept a NULL user. `customer` rows are deleted with the account.
- Webhook payloads are stored trimmed: no names, emails or card data. Logs hold ids and counts only.

## Tests

`state-machine.test.ts`, `guarantee.test.ts`, `plans.test.ts`, `checkout-summary.test.ts`,
`providers/dodo.test.ts`; against Postgres `billing.integration.test.ts` (ordering, concurrency, refunds, the
payment-before-subscription cases, reconciliation, reminders) and `refund-request.integration.test.ts`.
