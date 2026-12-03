import { and, eq, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "../../server/db/connect";
import {
  consentLog,
  newsletterEvent,
  newsletterSubscriber,
  payment,
  refundRequest,
  session,
  subscription,
  verification,
  webhookEvent,
} from "../../server/db/schema";

// The retention clean-up (T-045), run daily by the scheduled jobs (job `retention.cleanup`). Each rule matches a line
// of the privacy page's retention table (apps/web/content/pages/legal/privacy.mdx §6) and of
// governance/data-inventory.yaml; change all three together. Deletes by age only, so a second run in the same window
// finds nothing more to do.

const DAY = 86_400_000;

/** Retention periods in days. */
export const RETENTION = {
  /** `session.ip_address` is nulled this long after the session started (security logs: up to 30 days). */
  sessionIpDays: 30,
  /** A sign-up nobody confirmed is deleted after this long. */
  unconfirmedSubscriberDays: 30,
  /** Payment and email provider webhooks (idempotency and debugging). */
  webhookEventDays: 90,
  /** Newsletter delivery, open and click events. */
  newsletterEventDays: 365,
  /** Consent records, counted from the account's deletion. */
  consentAfterDeletionDays: 3 * 365,
  /** Refund and withdrawal requests (T-044), counted from when the request was closed. Open requests are kept. */
  refundRequestAfterCloseDays: 3 * 365,
  /**
   * Subscription and transaction records (tax and accounting law): a payment, and a subscription whose account was
   * deleted, 8 years (with their two leap days) after the row last changed. A live account's subscriptions stay.
   */
  billingRecordDays: 8 * 365 + 2,
  /**
   * `audit_log` (governance review A3): billing audit rows are evidence in payment disputes and the renewal reminder
   * reads its own rows to send once. Enforced by the database clock in prune_audit_log() (migration 0009), the only
   * way the app role may delete audit rows; keep the two equal (retention.test.ts checks the function's cut-off).
   */
  auditLogMonths: 13,
} as const;

const ago = (now: Date, days: number) => new Date(now.getTime() - days * DAY);

interface RetentionReport {
  expiredSessions: number;
  expiredVerifications: number;
  sessionIpsCleared: number;
  unconfirmedSubscribers: number;
  lapsedResubscriptions: number;
  webhookEvents: number;
  newsletterEvents: number;
  consentRecords: number;
  refundRequests: number;
  payments: number;
  orphanedSubscriptions: number;
  auditLogEntries: number;
}

export async function runRetention(db: Db, now: Date = new Date()): Promise<RetentionReport> {
  const count = (rows: unknown[]) => rows.length;

  const expiredSessions = count(
    await db.delete(session).where(lt(session.expiresAt, now)).returning({ id: session.id })
  );
  const expiredVerifications = count(
    await db.delete(verification).where(lt(verification.expiresAt, now)).returning({ id: verification.id })
  );
  const sessionIpsCleared = count(
    await db
      .update(session)
      .set({ ipAddress: null })
      .where(and(isNotNull(session.ipAddress), lt(session.createdAt, ago(now, RETENTION.sessionIpDays))))
      .returning({ id: session.id })
  );

  // A sign-up never confirmed: nothing was consented to, so nothing is kept. One that was confirmed before (then
  // unsubscribed and signed up again without confirming) goes back to unsubscribed, keeping its consent history
  // and the suppression record. The last confirmation email counts, so a re-sent link gets its full 30 days.
  const stale = sql`coalesce(${newsletterSubscriber.confirmationSentAt}, ${newsletterSubscriber.createdAt}) < ${ago(now, RETENTION.unconfirmedSubscriberDays)}`;
  const unconfirmedSubscribers = count(
    await db
      .delete(newsletterSubscriber)
      .where(and(eq(newsletterSubscriber.status, "pending"), isNull(newsletterSubscriber.confirmedAt), stale))
      .returning({ id: newsletterSubscriber.id })
  );
  const lapsedResubscriptions = count(
    await db
      .update(newsletterSubscriber)
      .set({ status: "unsubscribed" })
      .where(and(eq(newsletterSubscriber.status, "pending"), isNotNull(newsletterSubscriber.confirmedAt), stale))
      .returning({ id: newsletterSubscriber.id })
  );

  const webhookEvents = count(
    await db
      .delete(webhookEvent)
      .where(lt(webhookEvent.receivedAt, ago(now, RETENTION.webhookEventDays)))
      .returning({ id: webhookEvent.id })
  );
  const newsletterEvents = count(
    await db
      .delete(newsletterEvent)
      .where(lt(newsletterEvent.at, ago(now, RETENTION.newsletterEventDays)))
      .returning({ id: newsletterEvent.id })
  );
  const consentRecords = count(
    await db
      .delete(consentLog)
      .where(lt(consentLog.subjectDeletedAt, ago(now, RETENTION.consentAfterDeletionDays)))
      .returning({ id: consentLog.id })
  );

  const refundRequests = count(
    await db
      .delete(refundRequest)
      .where(lt(refundRequest.closedAt, ago(now, RETENTION.refundRequestAfterCloseDays)))
      .returning({ id: refundRequest.id })
  );

  const billingCutoff = ago(now, RETENTION.billingRecordDays);
  const payments = count(
    await db.delete(payment).where(lt(payment.updatedAt, billingCutoff)).returning({ id: payment.id })
  );
  const orphanedSubscriptions = count(
    await db
      .delete(subscription)
      .where(and(isNull(subscription.userId), lt(subscription.updatedAt, billingCutoff)))
      .returning({ id: subscription.id })
  );

  const pruned = await db.execute<{ deleted: number }>(sql`select prune_audit_log() as deleted`);
  const auditLogEntries = Number(pruned.rows[0]?.deleted ?? 0);

  return {
    expiredSessions,
    expiredVerifications,
    sessionIpsCleared,
    unconfirmedSubscribers,
    lapsedResubscriptions,
    webhookEvents,
    newsletterEvents,
    consentRecords,
    refundRequests,
    payments,
    orphanedSubscriptions,
    auditLogEntries,
  };
}
