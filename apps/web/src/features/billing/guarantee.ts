import type { Plan } from "./events";
import { coveredByAnotherPayment, type PaymentStatus } from "./state-machine";

// The 7-day money-back guarantee (refund policy, owner decision 2026-11-07). Pure, so it is unit-tested:
//
// - the customer's first payment (monthly or yearly) is refundable for 7 days, no questions asked
// - a yearly renewal is refundable for 7 days after the renewal charge (the reminder goes out at T-7 days)
// - monthly renewals after the first month aren't refundable
// - once per customer: only an earlier refund that ended access uses it up, i.e. a full refund of the payment for the
//   then-current period (the refund rule in ./AGENTS.md: accessAfterMoneyBack and coveredByAnotherPayment in
//   ./state-machine.ts). A partial refund, or the full refund of a duplicate charge or of an earlier period's
//   payment, keeps Pro and keeps the guarantee. Refunds are issued in the Dodo dashboard, which doesn't tell us why,
//   so a billing-error refund that ended access also closes it; those cases go through support anyway (billing
//   errors, failure to deliver and mandatory law are always refunded, on request)
//
// The account page only offers the request; the owner decides it (it can be declined for Terms breaches such as
// account sharing, copying or scraping) and issues it at the merchant of record.

export const GUARANTEE_DAYS = 7;
const DAY = 86_400_000;

export interface PaymentRecord {
  status: PaymentStatus;
  createdAt: Date;
  /** The plan of the subscription the payment belongs to, if known. */
  plan: Plan | null;
  /** Our subscription row the payment belongs to (`payment.subscription_id`); null when not linked yet. */
  subscriptionId: string | null;
}

export type GuaranteeResult =
  | { eligible: true; kind: "first_payment" | "yearly_renewal"; until: Date }
  | { eligible: false; reason: "no_payment" | "already_refunded" | "window_passed" | "monthly_renewal" | "disputed" };

const DISPUTED: ReadonlySet<PaymentStatus> = new Set(["disputed", "dispute_lost"]);
/** Charges that count for the window: still paid (a partial refund keeps the charge) or under dispute. */
const CHARGED: ReadonlySet<PaymentStatus> = new Set(["succeeded", "partially_refunded", "dispute_won", ...DISPUTED]);

/**
 * A refund that ended access, by the refund rule: a full refund that no other payment of the same subscription
 * covers (the subscription, or the unlinked payments together, as in settleMoneyBack in ./apply.ts). Judged on the
 * payments known now: a subscription whose access a refund ended is cancelled and never grants Pro again, so no later
 * charge of it can turn that refund into a covered one.
 */
function refundEndedAccess(refunded: PaymentRecord, payments: readonly PaymentRecord[]): boolean {
  if (refunded.status !== "refunded") return false;
  const others = payments.filter((p) => p !== refunded && p.subscriptionId === refunded.subscriptionId);
  return !coveredByAnotherPayment(refunded, others);
}

export function isGuaranteeEligible(payments: readonly PaymentRecord[], now: Date = new Date()): GuaranteeResult {
  if (payments.some((p) => refundEndedAccess(p, payments))) return { eligible: false, reason: "already_refunded" };
  const charged = payments
    .filter((p) => CHARGED.has(p.status))
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const latest = charged.at(-1);
  if (!latest) return { eligible: false, reason: "no_payment" };
  if (DISPUTED.has(latest.status)) return { eligible: false, reason: "disputed" };
  const until = new Date(latest.createdAt.getTime() + GUARANTEE_DAYS * DAY);
  if (now >= until) return { eligible: false, reason: "window_passed" };
  if (latest === charged[0]) return { eligible: true, kind: "first_payment", until };
  if (latest.plan === "pro_yearly") return { eligible: true, kind: "yearly_renewal", until };
  return { eligible: false, reason: "monthly_renewal" };
}
