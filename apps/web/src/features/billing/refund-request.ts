import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { EmailQueueProducer, EmailSender } from "@/features/email";
import type { Db } from "@/server/db/client";
import { auditLog, payment, refundRequest, subscription } from "@/server/db/schema";
import { HttpError } from "@/server/http";
import { isGuaranteeEligible, type GuaranteeResult } from "./guarantee";
import { sendRefundRequestEmails } from "./refund-notify";

// "Request a refund or withdraw from the contract" (T-044, finding C5), on Account → Billing. It records the
// request in `refund_request`, then emails the billing address (the owner decides it and issues any refund at the
// merchant of record) and sends the buyer a receipt. It never issues a refund and never cancels anything itself.
// One open request per subscription (a partial unique index backs the check). This is also the EU online
// withdrawal function: the `withdrawal` kind, confirmed with its own button, acknowledged by the receipt email.

const REFUND_REQUEST_KINDS = ["guarantee", "withdrawal", "other"] as const;
type RefundRequestKind = (typeof REFUND_REQUEST_KINDS)[number];
const REFUND_NOTE_MAX = 500;

/** The API body (the route() wrapper makes it strict). Mirrors the database check on `note`. */
export const refundRequestBody = z.object({
  kind: z.enum(REFUND_REQUEST_KINDS),
  note: z.string().trim().max(REFUND_NOTE_MAX).optional(),
});

/** The guarantee for a user's payments, as Account → Billing shows it (billingOverview uses the same query). */
async function guaranteeFor(db: Db, userId: string, now: Date = new Date()): Promise<GuaranteeResult> {
  const payments = await db
    .select({
      status: payment.status,
      createdAt: payment.createdAt,
      plan: subscription.plan,
      subscriptionId: payment.subscriptionId,
    })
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
 * inline otherwise), then marks the request notified (./refund-notify.ts). Throws if either send fails: the caller
 * logs it and still answers 200, because the row is the record; the hourly job retries it with a backoff.
 */
export async function notifyRefundRequest(
  db: Db,
  request: CreatedRequest,
  deps: { queue?: EmailQueueProducer | null; sender: EmailSender | (() => EmailSender) }
): Promise<void> {
  await sendRefundRequestEmails(db, request.id, deps);
}
