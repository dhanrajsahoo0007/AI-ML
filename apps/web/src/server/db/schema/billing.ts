import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  char,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { user } from "./auth";
import { createdAt, id, tz, updatedAt } from "./columns";

// Billing tables (plan §8.2, §9.3). Written only by the billing feature (stream L) inside a transaction per
// webhook; the paywall reads only `entitlement`. Money is stored in minor units (cents, paise) as bigint.

// The standby provider (plan §9.6) is added with an additive `ALTER TYPE … ADD VALUE` migration once chosen.
export const billingProvider = pgEnum("billing_provider", ["dodo"]);
export const plan = pgEnum("plan", ["pro_monthly", "pro_yearly"]);
export const subscriptionStatus = pgEnum("subscription_status", [
  "active",
  "on_hold",
  "cancelled",
  "expired",
  "failed",
]);
export const priceTier = pgEnum("price_tier", ["A", "B", "C"]);
export const paymentStatus = pgEnum("payment_status", [
  "succeeded",
  "failed",
  "refunded",
  "partially_refunded",
  "disputed",
  "dispute_won",
  "dispute_lost",
]);
export const tier = pgEnum("tier", ["free", "pro"]);

/** ISO 4217 upper-case code and ISO 3166-1 alpha-2 country, checked in the database too. */
const currencyCheck = (col: string) => sql.raw(`${col} ~ '^[A-Z]{3}$'`);
const countryCheck = (col: string) => sql.raw(`${col} IS NULL OR ${col} ~ '^[A-Z]{2}$'`);

// One row per (user, provider): a user who moves to the standby provider gets a second customer record and
// stays with the provider they subscribed through (plan §9.3). (The plan sketch had `user_id` alone as the key.)
export const customer = pgTable(
  "customer",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: billingProvider("provider").notNull(),
    providerCustomerId: text("provider_customer_id").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: "customer_pkey", columns: [t.userId, t.provider] }),
    uniqueIndex("customer_provider_customer_key").on(t.provider, t.providerCustomerId),
  ]
);

// Subscriptions are billing records (privacy page §6: kept 8 years): account deletion sets `user_id` to NULL instead
// of deleting the row (governance review A2), and the retention job deletes such orphaned rows 8 years after their
// last change (features/jobs/retention.ts). Every reader must accept a NULL user.
export const subscription = pgTable(
  "subscription",
  {
    id: id(),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    provider: billingProvider("provider").notNull(),
    providerSubscriptionId: text("provider_subscription_id").notNull(),
    plan: plan("plan").notNull(),
    status: subscriptionStatus("status").notNull(),
    currentPeriodEnd: tz("current_period_end"),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    currency: char("currency", { length: 3 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    country: char("country", { length: 2 }),
    priceTier: priceTier("price_tier"),
    providerPriceId: text("provider_price_id"),
    // T-043: a refund or lost dispute revokes access (`access_revoked_at`) and asks for the subscription to be
    // cancelled at the provider, so the customer is not charged again. The call happens after the webhook's
    // transaction (features/billing/cancellation.ts); a failure is recorded here and retried by the scheduled jobs.
    accessRevokedAt: tz("access_revoked_at"),
    providerCancelRequestedAt: tz("provider_cancel_requested_at"),
    providerCancelledAt: tz("provider_cancelled_at"),
    providerCancelAttempts: integer("provider_cancel_attempts").notNull().default(0),
    providerCancelAttemptedAt: tz("provider_cancel_attempted_at"),
    providerCancelError: text("provider_cancel_error"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("subscription_provider_cancel_pending_idx")
      .on(t.providerCancelRequestedAt)
      .where(sql`${t.providerCancelRequestedAt} is not null and ${t.providerCancelledAt} is null`),
    uniqueIndex("subscription_provider_subscription_key").on(t.provider, t.providerSubscriptionId),
    index("subscription_user_status_idx").on(t.userId, t.status),
    // At most one live subscription per user (on_hold is the dunning grace period, still live). The billing
    // code checks this too; the index is the backstop against races between two webhooks.
    uniqueIndex("subscription_one_live_per_user")
      .on(t.userId)
      .where(sql`${t.status} in ('active', 'on_hold')`),
    check("subscription_currency_check", currencyCheck("currency")),
    check("subscription_country_check", countryCheck("country")),
    check("subscription_amount_check", sql`${t.amountMinor} >= 0`),
  ]
);

// Derived from `subscription` by the billing code in the same transaction (plan §9.2). `version` is the `v`
// claim of the `tts_ent` cookie (plan §11.3): bumped on cancel, refund or dispute so older cookies stop being
// re-issued.
export const entitlement = pgTable(
  "entitlement",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    tier: tier("tier").notNull().default("free"),
    validUntil: tz("valid_until"),
    subscriptionId: uuid("subscription_id").references(() => subscription.id, { onDelete: "set null" }),
    version: integer("version").notNull().default(1),
    updatedAt: updatedAt(),
  },
  (t) => [index("entitlement_subscription_id_idx").on(t.subscriptionId)]
);

// Payments keep revenue reporting intact after an account is deleted: `user_id` is set to NULL (anonymised)
// instead of deleting the row; the retention job deletes a payment 8 years after its last change. Invoices
// themselves live with the merchant of record.
export const payment = pgTable(
  "payment",
  {
    id: id(),
    provider: billingProvider("provider").notNull(),
    providerPaymentId: text("provider_payment_id").notNull(),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    subscriptionId: uuid("subscription_id").references(() => subscription.id, { onDelete: "set null" }),
    // The provider's subscription id from the payment event. Dodo can send `payment.succeeded` before (or at the
    // same time as) `subscription.active`, so `subscription_id` may still be unknown when the payment is stored;
    // the subscription snapshot back-fills it from this column (features/billing/apply.ts).
    providerSubscriptionId: text("provider_subscription_id"),
    status: paymentStatus("status").notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    taxMinor: bigint("tax_minor", { mode: "number" }).notNull().default(0),
    amountUsdMinor: bigint("amount_usd_minor", { mode: "number" }),
    country: char("country", { length: 2 }),
    method: text("method"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("payment_provider_payment_key").on(t.provider, t.providerPaymentId),
    index("payment_user_id_idx").on(t.userId),
    index("payment_subscription_id_idx").on(t.subscriptionId),
    index("payment_unlinked_provider_subscription_idx")
      .on(t.provider, t.providerSubscriptionId)
      .where(sql`${t.subscriptionId} is null and ${t.providerSubscriptionId} is not null`),
    index("payment_created_at_idx").on(t.createdAt),
    check("payment_currency_check", currencyCheck("currency")),
    check("payment_country_check", countryCheck("country")),
  ]
);

export const fxRate = pgTable(
  "fx_rate",
  {
    date: date("date", { mode: "string" }).notNull(),
    currency: char("currency", { length: 3 }).notNull(),
    usdRate: numeric("usd_rate", { precision: 20, scale: 10 }).notNull(),
  },
  (t) => [
    primaryKey({ name: "fx_rate_pkey", columns: [t.date, t.currency] }),
    check("fx_rate_currency_check", currencyCheck("currency")),
    check("fx_rate_positive_check", sql`${t.usdRate} > 0`),
  ]
);

// Webhook idempotency and audit (plan §9.3 step 3): `INSERT … ON CONFLICT (provider, event_id) DO NOTHING`.
// Billing (dodo, later the standby) and email (resend) events share it, so `provider` is free text; `payload` is trimmed of personal fields.
export const webhookEvent = pgTable(
  "webhook_event",
  {
    id: id(),
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    type: text("type").notNull(),
    receivedAt: tz("received_at").notNull().defaultNow(),
    processedAt: tz("processed_at"),
    payload: jsonb("payload").notNull(),
    error: text("error"),
  },
  (t) => [
    uniqueIndex("webhook_event_provider_event_key").on(t.provider, t.eventId),
    index("webhook_event_unprocessed_idx")
      .on(t.receivedAt)
      .where(sql`${t.processedAt} is null`),
  ]
);

// T-044: "Request a refund or withdraw from the contract" on Account → Billing (also the EU online withdrawal
// function). Records the request only: the owner decides it and issues any refund at the merchant of record, then
// closes the row (`status` other than `open`, `closed_at` set). One open request per subscription. Account deletion
// keeps the row without the user reference and without the note (features/account/data.ts), like `payment`; the
// retention job deletes it 3 years after it was closed (features/jobs/retention.ts).
export const refundRequestKind = pgEnum("refund_request_kind", ["guarantee", "withdrawal", "other"]);
export const refundRequestStatus = pgEnum("refund_request_status", ["open", "refunded", "declined", "closed"]);

export const refundRequest = pgTable(
  "refund_request",
  {
    id: id(),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    subscriptionId: uuid("subscription_id").references(() => subscription.id, { onDelete: "set null" }),
    kind: refundRequestKind("kind").notNull(),
    /** Optional, at most 500 characters (zod in features/billing/refund-request.ts mirrors the check). */
    note: text("note"),
    status: refundRequestStatus("status").notNull().default("open"),
    /** Whether the 7-day money-back guarantee still applied when the request was made (features/billing/guarantee.ts). */
    guaranteeEligible: boolean("guarantee_eligible").notNull(),
    /** When the billing address was emailed; null if that failed (the row is the record either way). */
    notifiedAt: tz("notified_at"),
    /** Retries of a failed notification by the hourly job (features/billing/refund-notify.ts, governance review B4). */
    notifyAttempts: integer("notify_attempts").notNull().default(0),
    notifyAttemptedAt: tz("notify_attempted_at"),
    createdAt: createdAt(),
    closedAt: tz("closed_at"),
  },
  (t) => [
    index("refund_request_user_id_idx").on(t.userId),
    uniqueIndex("refund_request_one_open_per_subscription")
      .on(t.subscriptionId)
      .where(sql`${t.status} = 'open'`),
    index("refund_request_unnotified_idx")
      .on(t.createdAt)
      .where(sql`${t.notifiedAt} is null and ${t.status} = 'open'`),
    index("refund_request_closed_at_idx")
      .on(t.closedAt)
      .where(sql`${t.closedAt} is not null`),
    check("refund_request_note_check", sql`${t.note} is null or char_length(${t.note}) <= 500`),
    check("refund_request_closed_check", sql`(${t.status} = 'open') = (${t.closedAt} is null)`),
  ]
);
