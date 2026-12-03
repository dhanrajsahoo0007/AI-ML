import "server-only";
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { queueSync } from "@/features/newsletter/list-sync";
import type { Db } from "@/server/db/client";
import { emailHash, privacyHashSecret } from "@/server/db/email-hash";
import {
  account,
  auditLog,
  bookmark,
  consentLog,
  customer,
  entitlement,
  newsletterEvent,
  newsletterSubscriber,
  payment,
  practiceRating,
  practiceStory,
  progress,
  refundRequest,
  session,
  subscription,
  user,
} from "@/server/db/schema";

// The user's own data: the account page overview, the JSON export (GDPR art. 15/20, India DPDP) and account
// deletion. Every query is filtered by the signed-in user's id; nothing else is ever selected.

const EXPORT_FORMAT = "tokenstoscale/account-export@1";

export async function exportUserData(db: Db, userId: string, now = new Date()) {
  const [profile] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      emailVerified: user.emailVerified,
      image: user.image,
      role: user.role,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    })
    .from(user)
    .where(eq(user.id, userId));
  if (!profile) return null;

  const subscribers = await db.select().from(newsletterSubscriber).where(eq(newsletterSubscriber.userId, userId));
  const subscriberIds = subscribers.map((s) => s.id);

  const [
    accounts,
    sessions,
    consents,
    progressRows,
    bookmarks,
    customers,
    subscriptions,
    entitlements,
    payments,
    events,
  ] = await Promise.all([
    // Never tokens: only which provider is connected and when.
    db
      .select({
        providerId: account.providerId,
        accountId: account.accountId,
        scope: account.scope,
        createdAt: account.createdAt,
      })
      .from(account)
      .where(eq(account.userId, userId)),
    db
      .select({
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        expiresAt: session.expiresAt,
        ipAddress: session.ipAddress,
        userAgent: session.userAgent,
      })
      .from(session)
      .where(eq(session.userId, userId))
      .orderBy(desc(session.createdAt)),
    db
      .select({
        kind: consentLog.kind,
        textVersion: consentLog.textVersion,
        country: consentLog.country,
        at: consentLog.at,
      })
      .from(consentLog)
      // The account's own consents, and the newsletter consents of its linked subscriptions.
      .where(
        subscriberIds.length
          ? or(eq(consentLog.userId, userId), inArray(consentLog.subscriberId, subscriberIds))
          : eq(consentLog.userId, userId)
      ),
    db
      .select({ contentKey: progress.contentKey, completedAt: progress.completedAt, lastReadAt: progress.lastReadAt })
      .from(progress)
      .where(eq(progress.userId, userId)),
    db
      .select({ contentKey: bookmark.contentKey, createdAt: bookmark.createdAt })
      .from(bookmark)
      .where(eq(bookmark.userId, userId)),
    db
      .select({
        provider: customer.provider,
        providerCustomerId: customer.providerCustomerId,
        createdAt: customer.createdAt,
      })
      .from(customer)
      .where(eq(customer.userId, userId)),
    db.select().from(subscription).where(eq(subscription.userId, userId)),
    db.select().from(entitlement).where(eq(entitlement.userId, userId)),
    db.select().from(payment).where(eq(payment.userId, userId)),
    subscriberIds.length
      ? db.select().from(newsletterEvent).where(inArray(newsletterEvent.subscriberId, subscriberIds))
      : Promise.resolve([]),
  ]);

  // Refund and withdrawal requests (T-044).
  const refundRequests = await db
    .select({
      id: refundRequest.id,
      kind: refundRequest.kind,
      note: refundRequest.note,
      status: refundRequest.status,
      guaranteeEligible: refundRequest.guaranteeEligible,
      createdAt: refundRequest.createdAt,
      closedAt: refundRequest.closedAt,
    })
    .from(refundRequest)
    .where(eq(refundRequest.userId, userId));

  // Practice data: the user's ratings of their own answers, and the interview stories they wrote.
  const [practiceRatings, practiceStories] = await Promise.all([
    db
      .select({
        questionId: practiceRating.questionId,
        rating: practiceRating.rating,
        times: practiceRating.times,
        practisedAt: practiceRating.practisedAt,
      })
      .from(practiceRating)
      .where(eq(practiceRating.userId, userId)),
    db
      .select({
        id: practiceStory.id,
        title: practiceStory.title,
        situation: practiceStory.situation,
        action: practiceStory.action,
        result: practiceStory.result,
        learning: practiceStory.learning,
        covers: practiceStory.covers,
        updatedAt: practiceStory.updatedAt,
        createdAt: practiceStory.createdAt,
      })
      .from(practiceStory)
      .where(eq(practiceStory.userId, userId)),
  ]);

  return {
    format: EXPORT_FORMAT,
    exportedAt: now.toISOString(),
    profile,
    connectedAccounts: accounts,
    sessions,
    consents,
    progress: progressRows,
    bookmarks,
    practice: { ratings: practiceRatings, stories: practiceStories },
    billing: { customers, subscriptions, entitlement: entitlements[0] ?? null, payments, refundRequests },
    newsletter: { subscriptions: subscribers, events },
  };
}

/** What /account shows. */
export async function accountOverview(db: Db, userId: string) {
  const [profile, accounts, sessions, ent, completed, bookmarks] = await Promise.all([
    db
      .select({ name: user.name, email: user.email, image: user.image, createdAt: user.createdAt })
      .from(user)
      .where(eq(user.id, userId))
      .then((r) => r[0] ?? null),
    db
      .select({ providerId: account.providerId, createdAt: account.createdAt })
      .from(account)
      .where(eq(account.userId, userId)),
    db
      .select({
        id: session.id,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        userAgent: session.userAgent,
      })
      .from(session)
      .where(eq(session.userId, userId))
      .orderBy(desc(session.createdAt)),
    db
      .select({ tier: entitlement.tier, validUntil: entitlement.validUntil })
      .from(entitlement)
      .where(eq(entitlement.userId, userId))
      .then((r) => r[0] ?? null),
    db
      .select({ contentKey: progress.contentKey, completedAt: progress.completedAt })
      .from(progress)
      .where(eq(progress.userId, userId))
      .orderBy(desc(progress.lastReadAt))
      .limit(200),
    db
      .select({ contentKey: bookmark.contentKey })
      .from(bookmark)
      .where(eq(bookmark.userId, userId))
      .orderBy(desc(bookmark.createdAt))
      .limit(200),
  ]);
  if (!profile) return null;
  const proActive = ent?.tier === "pro" && (!ent.validUntil || ent.validUntil.getTime() > Date.now());
  return {
    profile,
    accounts,
    sessions,
    plan: proActive ? ("pro" as const) : ("free" as const),
    completed: completed.filter((p) => p.completedAt).map((p) => p.contentKey),
    bookmarks: bookmarks.map((b) => b.contentKey),
  };
}

// ── Deletion ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface LiveSubscription {
  id: string;
  provider: string;
  providerSubscriptionId: string;
}

/**
 * Cancels a live subscription with the payment provider before the account is deleted. The billing feature
 * registers the provider-backed one (features/billing/register.ts, loaded with the billing index, which the account
 * deletion route imports). Where none is registered (no provider configured), a live subscription blocks deletion,
 * so nobody is deleted while still being charged.
 */
export type SubscriptionCanceller = (sub: LiveSubscription) => Promise<void>;

let canceller: SubscriptionCanceller | null = null;

export function setSubscriptionCanceller(fn: SubscriptionCanceller | null): void {
  canceller = fn;
}

export class LiveSubscriptionError extends Error {
  override name = "LiveSubscriptionError";
}

/** consent_log's newsletter withdrawal version (features/newsletter/store.ts WITHDRAWN_VERSION). */
const WITHDRAWN = "withdrawn";

/**
 * Deletes the user. Most user-owned rows go with it (ON DELETE CASCADE): sessions, accounts, progress, bookmarks,
 * practice data, entitlement, customers. Payments and subscriptions stay as billing records (8 years, privacy page
 * §6) with `user_id` set to NULL; the subscriptions just cancelled at the provider are marked cancelled first, and
 * open refund or withdrawal requests are closed, so their 3-year retention starts. T-045, privacy page §6: consent records and the newsletter suppression record stay without the identity:
 * the address is replaced by its keyed hash (server/db/email-hash.ts), linked newsletter subscriptions are
 * unsubscribed (a withdrawal row is logged) and their Resend contact is queued for deletion, and the FKs set
 * `user_id` to NULL. The retention job (features/jobs/retention.ts) deletes the consent rows 3 years later. The
 * deletion itself is written to audit_log without personal data. Throws PrivacyHashNotConfiguredError (before
 * changing anything) when PRIVACY_HASH_SECRET is missing in staging or production.
 */
export async function deleteAccount(
  db: Db,
  userId: string,
  options: { hashSecret?: string; now?: Date } = {}
): Promise<{ cancelled: number }> {
  const secret = options.hashSecret ?? privacyHashSecret();
  const now = options.now ?? new Date();
  const live = await db
    .select({
      id: subscription.id,
      provider: subscription.provider,
      providerSubscriptionId: subscription.providerSubscriptionId,
    })
    .from(subscription)
    .where(and(eq(subscription.userId, userId), inArray(subscription.status, ["active", "on_hold"])));
  if (live.length && !canceller) {
    throw new LiveSubscriptionError("Cancel your subscription before deleting your account");
  }
  for (const sub of live) await canceller!(sub);

  await db.transaction(async (tx) => {
    const [profile] = await tx.select({ email: user.email }).from(user).where(eq(user.id, userId)).for("update");
    if (profile) {
      await tx
        .update(consentLog)
        .set({ subjectHash: await emailHash(profile.email, secret), subjectDeletedAt: now })
        .where(eq(consentLog.userId, userId));
    }
    const linked = await tx
      .select()
      .from(newsletterSubscriber)
      .where(eq(newsletterSubscriber.userId, userId))
      .for("update");
    for (const sub of linked) {
      const hash = sub.email ? await emailHash(sub.email, secret) : sub.emailHash!;
      const subscribed = sub.status === "pending" || sub.status === "active";
      if (subscribed) {
        await tx.insert(consentLog).values({
          subscriberId: sub.id,
          kind: "newsletter_opt_in",
          textVersion: WITHDRAWN,
          at: now,
          subjectHash: hash,
          subjectDeletedAt: now,
        });
      }
      await tx
        .update(consentLog)
        .set({ subjectHash: hash, subjectDeletedAt: now })
        .where(and(eq(consentLog.subscriberId, sub.id), isNull(consentLog.subjectDeletedAt)));
      await tx
        .update(newsletterSubscriber)
        .set({
          email: null,
          emailHash: hash,
          country: null,
          ...(subscribed ? { status: "unsubscribed" as const, unsubscribedAt: now } : {}),
        })
        .where(eq(newsletterSubscriber.id, sub.id));
      // The Resend contact (if it was ever pushed) is deleted by the list sync.
      await queueSync(tx, sub.id, now);
    }
    // The live subscriptions were cancelled at the provider above (immediately): record it, so the orphaned rows
    // are not live (reconciliation and the provider's own webhook can no longer reach them through a user).
    if (live.length) {
      await tx
        .update(subscription)
        .set({ status: "cancelled", providerCancelledAt: now, updatedAt: now })
        .where(
          inArray(
            subscription.id,
            live.map((s) => s.id)
          )
        );
    }
    // Refund and withdrawal requests stay for the record (T-044, like payments): user_id goes NULL with the user
    // row; the free-text note goes now, since it may hold personal data. A request still open is closed now: nobody
    // can be answered any more, and its 3-year retention counts from closed_at (an open row would be kept for ever).
    await tx.update(refundRequest).set({ note: null }).where(eq(refundRequest.userId, userId));
    const closedRequests = await tx
      .update(refundRequest)
      .set({ status: "closed", closedAt: now })
      .where(and(eq(refundRequest.userId, userId), eq(refundRequest.status, "open")))
      .returning({ id: refundRequest.id });
    await tx.delete(user).where(eq(user.id, userId));
    await tx.insert(auditLog).values({
      actor: userId,
      action: "account.delete",
      target: `user:${userId}`,
      meta: {
        cancelledSubscriptions: live.length,
        newsletterAnonymised: linked.length,
        refundRequestsClosed: closedRequests.length,
      },
    });
  });
  return { cancelled: live.length };
}
