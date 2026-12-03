import type { BillingEvent, Plan, SubscriptionSnapshot, SubscriptionStatus } from "./events";

// The billing state machine (plan §9.3). Pure: given what is stored and one provider-neutral event, it says
// what to store. The webhook handler (./apply.ts) runs it inside one transaction per event. Rules:
//
// - snapshots, not deltas: each subscription event carries the provider's full subscription, so a replay is
//   a no-op and the final state doesn't depend on delivery order
// - an event older than the newest one already applied to that subscription is stale and changes nothing
// - cancelled, expired and failed are terminal: a late `active` can't bring a subscription back
// - a full refund of the payment that pays for the current period, or a lost dispute, ends access (see
//   accessAfterMoneyBack) and cancels the subscription at the provider (T-043, ./cancellation.ts); a partial refund,
//   or a full refund of a duplicate charge or of an older period, keeps access and cancels nothing. A subscription
//   whose access was revoked never grants Pro again, so the provider's own `cancelled` webhook (whose period end is
//   still in the future) can't hand back what was refunded
// - entitlement: active → Pro until the period end (plus a day for the renewal webhook unless it ends);
//   on_hold → Pro for a 7-day grace period from when the hold began; cancelled → Pro until the paid period ends;
//   expired / failed → free. Cancel, refund and dispute-lost bump the entitlement version (`tts_ent` `v`)

export const GRACE_PERIOD_DAYS = 7;
export const RENEWAL_LEEWAY_MS = 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const LIVE: ReadonlySet<SubscriptionStatus> = new Set(["active", "on_hold"]);
const TERMINAL: ReadonlySet<SubscriptionStatus> = new Set(["cancelled", "expired", "failed"]);

export const isLive = (status: SubscriptionStatus) => LIVE.has(status);

export interface StoredSubscription {
  id: string;
  /** Null once the account was deleted (the row is kept for the billing records). */
  userId: string | null;
  status: SubscriptionStatus;
  plan: Plan;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  /** Access was revoked by a refund or a lost dispute (`subscription.access_revoked_at` is set). */
  accessRevoked?: boolean;
}

export interface StoredEntitlementRow {
  tier: "free" | "pro";
  validUntil: Date | null;
  subscriptionId: string | null;
  version: number;
}

export interface EntitlementChange {
  tier: "free" | "pro";
  validUntil: Date | null;
}

type SubscriptionEvent = Extract<BillingEvent, { kind: "subscription" }>;

type SubscriptionTransition =
  | { apply: false; reason: "pending" | "no_user" | "unknown_plan" | "stale" | "terminal" }
  | {
      apply: true;
      userId: string;
      plan: Plan;
      status: SubscriptionStatus;
      /** Null when another live subscription of the user owns the entitlement. */
      entitlement: EntitlementChange | null;
      bumpVersion: boolean;
    };

/** The status an event moves the subscription to: lifecycle event types win over the snapshot's status. */
export function targetStatus(event: SubscriptionEvent): SubscriptionStatus | "pending" {
  switch (event.type) {
    case "on_hold":
    case "cancelled":
    case "expired":
    case "failed":
      return event.type;
    default:
      return event.subscription.status;
  }
}

export function entitlementFor(input: {
  status: SubscriptionStatus;
  snapshot: Pick<SubscriptionSnapshot, "currentPeriodEnd" | "cancelAtPeriodEnd">;
  /** Already on hold: the grace period keeps its original end. */
  heldUntil: Date | null;
  occurredAt: Date;
  now: Date;
}): EntitlementChange {
  const { status, snapshot, heldUntil, occurredAt, now } = input;
  const end = snapshot.currentPeriodEnd;
  switch (status) {
    case "active":
      if (!end) return { tier: "pro", validUntil: new Date(now.getTime() + RENEWAL_LEEWAY_MS) };
      return {
        tier: "pro",
        validUntil: snapshot.cancelAtPeriodEnd ? end : new Date(end.getTime() + RENEWAL_LEEWAY_MS),
      };
    case "on_hold":
      return { tier: "pro", validUntil: heldUntil ?? new Date(occurredAt.getTime() + GRACE_PERIOD_DAYS * DAY_MS) };
    case "cancelled":
      return end && end > now ? { tier: "pro", validUntil: end } : { tier: "free", validUntil: now };
    case "expired":
    case "failed":
      return { tier: "free", validUntil: now };
  }
}

export function subscriptionTransition(input: {
  event: SubscriptionEvent;
  current: StoredSubscription | null;
  entitlement: StoredEntitlementRow | null;
  /** occurredAt of the newest event already applied to this subscription. */
  lastAppliedAt: Date | null;
  /** The user has another live subscription (that one keeps the entitlement unless this one goes live). */
  otherLive: boolean;
  now: Date;
}): SubscriptionTransition {
  const { event, current, entitlement, lastAppliedAt, otherLive, now } = input;
  const snap = event.subscription;
  const status = targetStatus(event);
  if (status === "pending") return { apply: false, reason: "pending" };
  const userId = current?.userId ?? snap.userId;
  if (!userId) return { apply: false, reason: "no_user" };
  const plan = snap.plan ?? current?.plan;
  if (!plan) return { apply: false, reason: "unknown_plan" };
  if (lastAppliedAt && event.occurredAt < lastAppliedAt) return { apply: false, reason: "stale" };
  if (current && TERMINAL.has(current.status) && isLive(status)) return { apply: false, reason: "terminal" };

  const heldUntil =
    current?.status === "on_hold" && entitlement?.subscriptionId === current.id ? entitlement.validUntil : null;
  // A live subscription takes the entitlement over (any older live one is superseded); a non-live one only
  // changes it when no other live subscription holds it.
  // A refunded or charged-back subscription is still stored as the provider reports it, but never grants Pro
  // again (and never takes the entitlement from another live subscription); revoke() already bumped the version.
  if (current?.accessRevoked) {
    return {
      apply: true,
      userId,
      plan,
      status,
      entitlement: otherLive ? null : { tier: "free", validUntil: now },
      bumpVersion: false,
    };
  }
  const owns = isLive(status) || !otherLive;
  const cancelling = TERMINAL.has(status) || (snap.cancelAtPeriodEnd && !current?.cancelAtPeriodEnd);
  return {
    apply: true,
    userId,
    plan,
    status,
    entitlement: owns ? entitlementFor({ status, snapshot: snap, heldUntil, occurredAt: event.occurredAt, now }) : null,
    bumpVersion: owns && cancelling,
  };
}

// ── Payments, refunds, disputes ──────────────────────────────────────────────────────────────────────────────

export type PaymentStatus =
  "succeeded" | "failed" | "refunded" | "partially_refunded" | "disputed" | "dispute_won" | "dispute_lost";

type MoneyEvent = Extract<BillingEvent, { kind: "payment" | "refund" | "dispute" }>;

/**
 * The payment row's status after an event. A payment's own success/failure never overwrites what a later
 * refund or dispute recorded (they can arrive first), and a lost dispute or full refund is final.
 */
export function paymentStatusAfter(current: PaymentStatus | null, event: MoneyEvent): PaymentStatus {
  const final = current === "refunded" || current === "dispute_lost";
  switch (event.kind) {
    case "payment":
      return current === null || current === "succeeded" || current === "failed" ? event.type : current;
    case "refund":
      if (final) return current;
      return event.refund.partial ? "partially_refunded" : "refunded";
    case "dispute":
      if (final) return current;
      if (event.type === "opened") return current === "dispute_won" ? current : "disputed";
      return event.type === "won" ? "dispute_won" : "dispute_lost";
  }
}

/** A status that gives money back to the buyer: a refund (full or partial) or a lost dispute. */
export function isMoneyBack(status: PaymentStatus): boolean {
  return status === "refunded" || status === "partially_refunded" || status === "dispute_lost";
}

/** A payment that still pays for its period: succeeded, partly refunded (access kept) or a dispute we won. */
function paysForPeriod(status: PaymentStatus): boolean {
  return status === "succeeded" || status === "partially_refunded" || status === "dispute_won";
}

/**
 * How close two charges of one subscription must be to pay for the same period. The payment row stores no billing
 * period, so this is the proxy: the shortest period we sell is a month (28 days at least), so two charges less than
 * 7 days apart can't be for different periods, while a renewal is never that close to the charge before it.
 */
export const SAME_PERIOD_WINDOW_DAYS = 7;
const SAME_PERIOD_WINDOW_MS = SAME_PERIOD_WINDOW_DAYS * DAY_MS;

export interface PaymentFact {
  status: PaymentStatus;
  /** When we first stored the payment (`payment.created_at`). */
  createdAt: Date;
}

/**
 * Whether another payment of the same subscription still pays for the period of `refunded`: it is not refunded in
 * full nor lost in a dispute, and it was charged no more than SAME_PERIOD_WINDOW_DAYS before `refunded` (a duplicate
 * charge) or at any time after it (`refunded` was then for an older period, not the current one).
 */
export function coveredByAnotherPayment(refunded: PaymentFact, others: readonly PaymentFact[]): boolean {
  const from = refunded.createdAt.getTime() - SAME_PERIOD_WINDOW_MS;
  return others.some((o) => paysForPeriod(o.status) && o.createdAt.getTime() >= from);
}

export type AccessAfterMoneyBack =
  | { end: true; reason: "refunded" | "dispute_lost" }
  | { end: false; reason: "partial_refund" | "covered_by_another_payment" };

/**
 * What a refund or a lost dispute does to access (refund policy, governance review A1b):
 *
 * - a lost dispute always ends access
 * - a partial refund never does
 * - a full refund ends access only when no other payment of the subscription pays for the same period
 *   (coveredByAnotherPayment): refunding the payment for the current period ends Pro and cancels the subscription;
 *   refunding a duplicate charge, or a payment for an earlier period, keeps both
 *
 * Null for a status that gives nothing back.
 */
export function accessAfterMoneyBack(status: PaymentStatus, covered: boolean): AccessAfterMoneyBack | null {
  switch (status) {
    case "dispute_lost":
      return { end: true, reason: "dispute_lost" };
    case "partially_refunded":
      return { end: false, reason: "partial_refund" };
    case "refunded":
      return covered ? { end: false, reason: "covered_by_another_payment" } : { end: true, reason: "refunded" };
    default:
      return null;
  }
}

/**
 * Whether a revoked subscription still has to be cancelled at the provider (T-043): only while we think it is live
 * (a cancelled, expired or failed one can't charge again) and not already confirmed cancelled there.
 */
export function needsProviderCancel(sub: { status: SubscriptionStatus; providerCancelledAt: Date | null }): boolean {
  return isLive(sub.status) && sub.providerCancelledAt === null;
}
