import "server-only";
import { desc, eq } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { currentEntitlement, payment, subscription } from "@/server/db/schema";
import { isGuaranteeEligible } from "./guarantee";
import { openRefundRequest } from "./refund-request";

// What /account/billing shows (plan §9.3): the latest subscription, the effective entitlement, recent payments and
// whether the 7-day money-back guarantee still applies, and any open refund or withdrawal request (T-044).

export async function billingOverview(db: Db, userId: string) {
  const [sub] = await db
    .select()
    .from(subscription)
    .where(eq(subscription.userId, userId))
    .orderBy(desc(subscription.updatedAt))
    .limit(1);
  const [ent] = await db
    .select({ tier: currentEntitlement.tier, validUntil: currentEntitlement.validUntil })
    .from(currentEntitlement)
    .where(eq(currentEntitlement.userId, userId))
    .limit(1);
  const payments = await db
    .select({
      id: payment.id,
      status: payment.status,
      currency: payment.currency,
      amountMinor: payment.amountMinor,
      createdAt: payment.createdAt,
      plan: subscription.plan,
      subscriptionId: payment.subscriptionId,
    })
    .from(payment)
    .leftJoin(subscription, eq(subscription.id, payment.subscriptionId))
    .where(eq(payment.userId, userId))
    .orderBy(desc(payment.createdAt))
    .limit(50);
  return {
    subscription: sub ?? null,
    tier: ent?.tier ?? "free",
    validUntil: ent?.validUntil ?? null,
    payments: payments.slice(0, 12),
    guarantee: isGuaranteeEligible(payments),
    refundRequest: await openRefundRequest(db, userId),
  };
}
