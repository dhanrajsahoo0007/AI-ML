import "server-only";
import { and, desc, eq, gte, isNotNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/server/db/client";
import { auditLog, refundRequest, subscription } from "@/server/db/schema";
import { HttpError } from "@/server/http";

// The admin side of refund and withdrawal requests (governance hardening A3): /admin/refunds lists open and recent
// requests, /admin/refunds/<id> shows one with its note, and POST /api/admin/refund-requests closes one as
// refunded, declined or closed. Closing only records the decision: it never issues a refund, never cancels a
// subscription and never emails anyone. Refunds are issued in the merchant of record's dashboard, and the refund
// webhook then applies the refund rule (./AGENTS.md). Every close is written to audit_log.

const CLOSE_STATUSES = ["refunded", "declined", "closed"] as const;
type CloseStatus = (typeof CLOSE_STATUSES)[number];

/** How far back closed requests are listed. */
export const RECENT_CLOSED_DAYS = 90;
const LIST_LIMIT = 200;
const DAY = 86_400_000;

/** The API body (the route() wrapper makes it strict). */
export const closeRefundRequestBody = z.object({
  id: z.uuid(),
  status: z.enum(CLOSE_STATUSES),
});

/** The list: no note text and no customer identity, only whether a note exists. Open requests first. */
export async function listRefundRequests(db: Db, now: Date = new Date()) {
  const since = new Date(now.getTime() - RECENT_CLOSED_DAYS * DAY);
  return db
    .select({
      id: refundRequest.id,
      kind: refundRequest.kind,
      status: refundRequest.status,
      createdAt: refundRequest.createdAt,
      closedAt: refundRequest.closedAt,
      guaranteeEligible: refundRequest.guaranteeEligible,
      notified: isNotNull(refundRequest.notifiedAt),
      hasNote: isNotNull(refundRequest.note),
      plan: subscription.plan,
      subscriptionStatus: subscription.status,
      accessRevoked: isNotNull(subscription.accessRevokedAt),
    })
    .from(refundRequest)
    .leftJoin(subscription, eq(subscription.id, refundRequest.subscriptionId))
    .where(or(eq(refundRequest.status, "open"), gte(refundRequest.closedAt, since)))
    .orderBy(sql`${refundRequest.status} = 'open' desc`, desc(refundRequest.createdAt))
    .limit(LIST_LIMIT);
}

/** One request with its note, for the detail page. Null when there is no such request. */
export async function refundRequestDetail(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await db
    .select({
      id: refundRequest.id,
      kind: refundRequest.kind,
      status: refundRequest.status,
      note: refundRequest.note,
      createdAt: refundRequest.createdAt,
      closedAt: refundRequest.closedAt,
      guaranteeEligible: refundRequest.guaranteeEligible,
      notified: isNotNull(refundRequest.notifiedAt),
      plan: subscription.plan,
      subscriptionStatus: subscription.status,
      providerSubscriptionId: subscription.providerSubscriptionId,
      accessRevoked: isNotNull(subscription.accessRevokedAt),
    })
    .from(refundRequest)
    .leftJoin(subscription, eq(subscription.id, refundRequest.subscriptionId))
    .where(eq(refundRequest.id, id))
    .limit(1);
  return row ?? null;
}

/**
 * Closes an open request with the admin's decision and writes `admin.refund_request_closed` to audit_log, in one
 * transaction. 404 `not_found` for an unknown id; 409 `already_closed` when it was closed before (nothing changes).
 */
export async function closeRefundRequest(
  db: Db,
  input: { id: string; status: CloseStatus; actor: string; now?: Date }
): Promise<{ id: string; status: CloseStatus; closedAt: Date }> {
  const now = input.now ?? new Date();
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(refundRequest)
      .set({ status: input.status, closedAt: now })
      .where(and(eq(refundRequest.id, input.id), eq(refundRequest.status, "open")))
      .returning({ id: refundRequest.id, kind: refundRequest.kind });
    if (!row) {
      const [existing] = await tx
        .select({ status: refundRequest.status })
        .from(refundRequest)
        .where(eq(refundRequest.id, input.id))
        .limit(1);
      if (!existing) throw new HttpError(404, "not_found", "There is no such refund request");
      throw new HttpError(409, "already_closed", `This request was already closed as ${existing.status}`);
    }
    await tx.insert(auditLog).values({
      actor: input.actor,
      action: "admin.refund_request_closed",
      target: `refund_request:${row.id}`,
      meta: { status: input.status, kind: row.kind },
    });
    return { id: row.id, status: input.status, closedAt: now };
  });
}
