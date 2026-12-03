import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { enqueueEmail, type EmailQueueProducer, type EmailSender } from "@/features/email";
import { business } from "@/config/business";
import type { Db } from "@/server/db/client";
import { auditLog, payment, refundRequest, subscription, user } from "@/server/db/schema";
import { HttpError } from "@/server/http";
import { GUARANTEE_DAYS, isGuaranteeEligible, type GuaranteeResult } from "./guarantee";
import { PLANS } from "./plans";

// "Request a refund or withdraw from the contract" (T-044, finding C5), on Account → Billing. It records the
// request in `refund_request`, then emails the billing address (the owner decides it and issues any refund at the
// merchant of record) and sends the buyer a receipt. It never issues a refund and never cancels anything itself.
// One open request per subscription (a partial unique index backs the check). This is also the EU online
// withdrawal function: the `withdrawal` kind, confirmed with its own button, acknowledged by the receipt email.

export const REFUND_REQUEST_KINDS = ["guarantee", "withdrawal", "other"] as const;
export type RefundRequestKind = (typeof REFUND_REQUEST_KINDS)[number];
export const REFUND_NOTE_MAX = 500;

/** The API body (the route() wrapper makes it strict). Mirrors the database check on `note`. */
export const refundRequestBody = z.object({
  kind: z.enum(REFUND_REQUEST_KINDS),
  note: z.string().trim().max(REFUND_NOTE_MAX).optional(),
});

/** The guarantee for a user's payments, as Account → Billing shows it (billingOverview uses the same query). */
export async function guaranteeFor(db: Db, userId: string, now: Date = new Date()): Promise<GuaranteeResult> {
  const payments = await db
    .select({ status: payment.status, createdAt: payment.createdAt, plan: subscription.plan })
    .from(payment)
    .leftJoin(subscription, eq(subscription.id, payment.subscriptionId))
    .where(eq(payment.userId, userId))
    .orderBy(desc(payment.createdAt))
    .limit(50);
  return isGuaranteeEligible(payments, now);
}

/** The user's open request, if any (shown on Account → Billing instead of the form). */
export async function openRefundRequest(db: Db, userId: string) {
  const [row] = await db
    .select({ id: refundRequest.id, kind: refundRequest.kind, createdAt: refundRequest.createdAt })
    .from(refundRequest)
    .where(and(eq(refundRequest.userId, userId), eq(refundRequest.status, "open")))
    .orderBy(desc(refundRequest.createdAt))
    .limit(1);
  return row ?? null;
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
export function describeGuarantee(g: GuaranteeResult): string {
  return g.eligible ? `Applies until ${date(g.until)}` : `No longer applies (${NOT_ELIGIBLE[g.reason]})`;
}

interface RefundRequestInput {
  userId: string;
  kind: RefundRequestKind;
  note?: string;
  now?: Date;
}

/**
 * Records a request against the user's latest subscription. 404 `no_subscription` without one; 409
 * `request_open` when that subscription already has an open request.
 */
export async function createRefundRequest(db: Db, input: RefundRequestInput) {
  const now = input.now ?? new Date();
  const [sub] = await db
    .select({
      id: subscription.id,
      plan: subscription.plan,
      providerSubscriptionId: subscription.providerSubscriptionId,
    })
    .from(subscription)
    .where(eq(subscription.userId, input.userId))
    .orderBy(desc(subscription.updatedAt))
    .limit(1);
  if (!sub) throw new HttpError(404, "no_subscription", "There is no subscription to request a refund for");

  const open = () =>
    new HttpError(
      409,
      "request_open",
      "You already have an open request; we'll reply by email before you send another"
    );
  const [existing] = await db
    .select({ id: refundRequest.id })
    .from(refundRequest)
    .where(and(eq(refundRequest.subscriptionId, sub.id), eq(refundRequest.status, "open")))
    .limit(1);
  if (existing) throw open();

  const guarantee = await guaranteeFor(db, input.userId, now);
  const note = input.note?.trim() ? input.note.trim() : null;
  const [row] = await db
    .insert(refundRequest)
    .values({
      userId: input.userId,
      subscriptionId: sub.id,
      kind: input.kind,
      note,
      guaranteeEligible: guarantee.eligible,
      createdAt: now,
    })
    // The partial unique index (one open request per subscription) settles a race between two submits.
    .onConflictDoNothing()
    .returning({ id: refundRequest.id, createdAt: refundRequest.createdAt });
  if (!row) throw open();
  await db.insert(auditLog).values({
    actor: input.userId,
    action: "billing.refund_requested",
    target: `refund_request:${row.id}`,
    meta: { kind: input.kind, guaranteeEligible: guarantee.eligible, subscription: sub.id },
  });
  return { id: row.id, createdAt: row.createdAt, kind: input.kind, note, guarantee, subscription: sub };
}

type CreatedRequest = Awaited<ReturnType<typeof createRefundRequest>>;

/**
 * Emails the billing address and sends the buyer a receipt (on the queue when `queue` is the EMAIL_QUEUE binding,
 * inline otherwise). Then marks the request notified. Throws if either send fails: the caller logs it and still
 * answers 200, because the row is the record and the owner sees open requests without the email.
 */
export async function notifyRefundRequest(
  db: Db,
  request: CreatedRequest,
  deps: { queue?: EmailQueueProducer | null; sender: EmailSender | (() => EmailSender) }
): Promise<void> {
  const [customer] = await db
    .select({ email: user.email, name: user.name })
    .from(user)
    .innerJoin(refundRequest, eq(refundRequest.userId, user.id))
    .where(eq(refundRequest.id, request.id))
    .limit(1);
  if (!customer) return;
  const data = {
    requestId: request.id,
    kind: request.kind,
    note: request.note,
    receivedAt: dateTime(request.createdAt),
    plan: PLANS[request.subscription.plan].label,
    guarantee: describeGuarantee(request.guarantee),
    customerEmail: customer.email,
    customerName: customer.name,
    providerSubscriptionId: request.subscription.providerSubscriptionId,
  };
  await enqueueEmail(
    {
      kind: "billing.refund-request",
      to: business.BILLING_EMAIL,
      data,
      idempotencyKey: `billing.refund-request:${request.id}`,
    },
    deps
  );
  await enqueueEmail(
    {
      kind: "billing.refund-request-receipt",
      to: customer.email,
      data,
      idempotencyKey: `billing.refund-request-receipt:${request.id}`,
    },
    deps
  );
  await db.update(refundRequest).set({ notifiedAt: new Date() }).where(eq(refundRequest.id, request.id));
}
