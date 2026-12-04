import { and, count, desc, eq, gte, isNotNull, isNull, lt, lte, sql } from "drizzle-orm";
import { business } from "../../config/business";
import type { Db } from "../../server/db/connect";
import { payment, refundRequest, subscription, user } from "../../server/db/schema";
import { enqueueEmail, type EmailQueueProducer, type EmailSender } from "../email";
import { GUARANTEE_DAYS, isGuaranteeEligible, type GuaranteeResult } from "./guarantee";
import { PLANS } from "./plans";

// The two emails of a refund or withdrawal request (T-044): the notice to the billing address and the receipt to the
// buyer. Sent right after the request (features/billing/refund-request.ts, from the route) and, when that fails,
// retried by the hourly scheduled job `billing.refund-notifications` (features/jobs/scheduled.ts, governance review
// B4) with a backoff, at most REFUND_NOTIFY_MAX_ATTEMPTS times. Everything is rebuilt from the database, so a retry
// sends what the first attempt would have. Both emails carry the request's idempotency keys, so a retry after a
// half-sent attempt doesn't send the first one twice. No `server-only` here: the scheduled jobs import it.

const MINUTE = 60_000;

/** Retries after the first attempt (made by the request itself) failed. */
export const REFUND_NOTIFY_MAX_ATTEMPTS = 8;

/** Wait before retry number `attempts + 1`: 15 minutes doubling, at most 12 hours (about 2 days in all). */
export function notifyRetryAfterMs(attempts: number): number {
  return Math.min(15 * MINUTE * 2 ** attempts, 12 * 60 * MINUTE);
}

const date = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const dateTime = (d: Date) =>
  `${date(d)}, ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })} UTC`;

const NOT_ELIGIBLE: Record<Exclude<GuaranteeResult, { eligible: true }>["reason"], string> = {
  no_payment: "no payment recorded yet",
  already_refunded: "already used",
  window_passed: `more than ${GUARANTEE_DAYS} days since the last payment`,
  monthly_renewal: "monthly renewals aren't covered",
  disputed: "the payment is disputed",
};

/** One line for the emails: "Applies until 9 December 2026" / "No longer applies (already used)". */
function describeGuarantee(g: GuaranteeResult): string {
  return g.eligible ? `Applies until ${date(g.until)}` : `No longer applies (${NOT_ELIGIBLE[g.reason]})`;
}

interface NotifyDeps {
  queue?: EmailQueueProducer | null;
  sender: EmailSender | (() => EmailSender);
}

/**
 * Emails the billing address and sends the buyer a receipt for request `requestId`, then marks it notified. The
 * guarantee line is computed as it stood when the request was made. Returns false (sending nothing) when the request
 * or its account is gone. Throws when a send fails.
 */
export async function sendRefundRequestEmails(
  db: Db,
  requestId: string,
  deps: NotifyDeps,
  now: Date = new Date()
): Promise<boolean> {
  const [row] = await db
    .select({
      id: refundRequest.id,
      userId: refundRequest.userId,
      kind: refundRequest.kind,
      note: refundRequest.note,
      createdAt: refundRequest.createdAt,
      plan: subscription.plan,
      providerSubscriptionId: subscription.providerSubscriptionId,
      email: user.email,
      name: user.name,
    })
    .from(refundRequest)
    .innerJoin(user, eq(user.id, refundRequest.userId))
    .leftJoin(subscription, eq(subscription.id, refundRequest.subscriptionId))
    .where(eq(refundRequest.id, requestId))
    .limit(1);
  if (!row || !row.userId) return false;
  const payments = await db
    .select({
      status: payment.status,
      createdAt: payment.createdAt,
      plan: subscription.plan,
      subscriptionId: payment.subscriptionId,
    })
    .from(payment)
    .leftJoin(subscription, eq(subscription.id, payment.subscriptionId))
    .where(and(eq(payment.userId, row.userId), lte(payment.createdAt, row.createdAt)))
    .orderBy(desc(payment.createdAt))
    .limit(50);
  const data = {
    requestId: row.id,
    kind: row.kind,
    note: row.note,
    receivedAt: dateTime(row.createdAt),
    plan: row.plan ? PLANS[row.plan].label : "Unknown",
    guarantee: describeGuarantee(isGuaranteeEligible(payments, row.createdAt)),
    customerEmail: row.email,
    customerName: row.name,
    providerSubscriptionId: row.providerSubscriptionId ?? "unknown",
  };
  await enqueueEmail(
    {
      kind: "billing.refund-request",
      to: business.BILLING_EMAIL,
      data,
      idempotencyKey: `billing.refund-request:${row.id}`,
    },
    deps
  );
  await enqueueEmail(
    {
      kind: "billing.refund-request-receipt",
      to: row.email,
      data,
      idempotencyKey: `billing.refund-request-receipt:${row.id}`,
    },
    deps
  );
  await db.update(refundRequest).set({ notifiedAt: now }).where(eq(refundRequest.id, row.id));
  return true;
}

interface RetryReport {
  notified: number;
  failed: number;
  /** Open requests still not notified after every attempt: the owner must look at them (they are in the table). */
  givenUp: number;
}

/**
 * Retries the notification of every open request whose emails failed, once its backoff has passed (counted from the
 * last attempt, or from the request for the first retry). Each row is claimed by bumping its attempt count, so two
 * overlapping runs never both send. Never throws for a failed send; errors are not stored (they can hold addresses).
 */
export async function retryRefundRequestNotifications(
  db: Db,
  deps: NotifyDeps,
  options: { now?: Date; limit?: number } = {}
): Promise<RetryReport> {
  const now = options.now ?? new Date();
  const pending = await db
    .select({
      id: refundRequest.id,
      attempts: refundRequest.notifyAttempts,
      attemptedAt: refundRequest.notifyAttemptedAt,
      createdAt: refundRequest.createdAt,
    })
    .from(refundRequest)
    .where(
      and(
        isNull(refundRequest.notifiedAt),
        eq(refundRequest.status, "open"),
        isNotNull(refundRequest.userId),
        lt(refundRequest.notifyAttempts, REFUND_NOTIFY_MAX_ATTEMPTS)
      )
    )
    .orderBy(refundRequest.createdAt)
    .limit(options.limit ?? 50);

  const report: RetryReport = { notified: 0, failed: 0, givenUp: 0 };
  for (const row of pending) {
    const since = (row.attemptedAt ?? row.createdAt).getTime();
    if (since + notifyRetryAfterMs(row.attempts) > now.getTime()) continue;
    const [claimed] = await db
      .update(refundRequest)
      .set({ notifyAttempts: sql`${refundRequest.notifyAttempts} + 1`, notifyAttemptedAt: now })
      .where(
        and(
          eq(refundRequest.id, row.id),
          eq(refundRequest.notifyAttempts, row.attempts),
          isNull(refundRequest.notifiedAt)
        )
      )
      .returning({ id: refundRequest.id });
    if (!claimed) continue;
    try {
      if (await sendRefundRequestEmails(db, row.id, deps, now)) report.notified++;
    } catch {
      report.failed++;
    }
  }
  const [exhausted] = await db
    .select({ n: count() })
    .from(refundRequest)
    .where(
      and(
        isNull(refundRequest.notifiedAt),
        eq(refundRequest.status, "open"),
        gte(refundRequest.notifyAttempts, REFUND_NOTIFY_MAX_ATTEMPTS)
      )
    );
  report.givenUp = exhausted?.n ?? 0;
  return report;
}
