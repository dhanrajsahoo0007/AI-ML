import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Db } from "@/server/db/client";
import { auditLog, subscription } from "@/server/db/schema";
import type { PaymentProvider } from "./port";

// T-043: a refund inside the guarantee or a lost dispute revokes access in the webhook's transaction (./apply.ts,
// `revoke`) and sets `subscription.provider_cancel_requested_at`. This module makes the provider call afterwards:
//
//   - idempotent: the provider's current state is read first; a subscription that has already ended there is only
//     marked done, and a done row is never picked again
//   - never loses the revocation: the access change is already committed; a failed call is recorded on the row
//     (`provider_cancel_attempts`, `provider_cancel_error`, no personal data) and retried by the scheduled jobs
//     (features/jobs/scheduled.ts) with a backoff
//   - the provider's own `cancelled` webhook also marks the row done (./apply.ts)

const MINUTE = 60_000;
/** Backoff between attempts: 5 min doubling, at most 6 hours. */
export function retryAfterMs(attempts: number): number {
  return Math.min(5 * MINUTE * 2 ** Math.max(attempts - 1, 0), 6 * 60 * MINUTE);
}

const ENDED = new Set(["cancelled", "expired", "failed"]);

export interface CancellationReport {
  cancelled: number;
  alreadyEnded: number;
  failed: number;
}

/**
 * Cancels every subscription of `provider` whose cancellation is pending and due. `onlyFresh` limits it to rows
 * never tried (the webhook route, so a provider outage can't slow every webhook down); the scheduled job retries the
 * rest once their backoff has passed. Never throws for a provider failure.
 */
export async function cancelRevokedSubscriptions(
  db: Db,
  provider: Pick<PaymentProvider, "id" | "cancel" | "getSubscription">,
  options: { now?: Date; limit?: number; onlyFresh?: boolean } = {}
): Promise<CancellationReport> {
  const now = options.now ?? new Date();
  const pending = await db
    .select({
      id: subscription.id,
      providerSubscriptionId: subscription.providerSubscriptionId,
      attempts: subscription.providerCancelAttempts,
      attemptedAt: subscription.providerCancelAttemptedAt,
    })
    .from(subscription)
    .where(
      and(
        eq(subscription.provider, provider.id),
        isNotNull(subscription.providerCancelRequestedAt),
        isNull(subscription.providerCancelledAt),
        options.onlyFresh ? eq(subscription.providerCancelAttempts, 0) : undefined
      )
    )
    .orderBy(asc(subscription.providerCancelRequestedAt))
    .limit(options.limit ?? 100);

  const report: CancellationReport = { cancelled: 0, alreadyEnded: 0, failed: 0 };
  for (const row of pending) {
    if (row.attemptedAt && row.attemptedAt.getTime() + retryAfterMs(row.attempts) > now.getTime()) continue;
    // Claim the row for this attempt: a concurrent run that read the same row finds the count changed and skips it.
    const [claimed] = await db
      .update(subscription)
      .set({
        providerCancelAttempts: sql`${subscription.providerCancelAttempts} + 1`,
        providerCancelAttemptedAt: now,
        updatedAt: now,
      })
      .where(
        and(
          eq(subscription.id, row.id),
          eq(subscription.providerCancelAttempts, row.attempts),
          isNull(subscription.providerCancelledAt)
        )
      )
      .returning({ id: subscription.id });
    if (!claimed) continue;
    const target = `subscription:${row.id}`;
    try {
      const current = await provider.getSubscription(row.providerSubscriptionId);
      const ended = ENDED.has(current.status);
      if (!ended) await provider.cancel(row.providerSubscriptionId);
      await db
        .update(subscription)
        .set({ providerCancelledAt: now, providerCancelError: null, updatedAt: now })
        .where(eq(subscription.id, row.id));
      await db.insert(auditLog).values({
        actor: "system:billing",
        action: ended ? "billing.provider_cancel_skipped" : "billing.provider_cancelled",
        target,
        meta: { provider: provider.id, reason: ended ? `already_${current.status}` : "access_revoked" },
      });
      if (ended) report.alreadyEnded++;
      else report.cancelled++;
    } catch (err) {
      // Provider errors carry the method, path and status only (providers/dodo.ts never echoes the body).
      const message = (err instanceof Error ? `${err.name}: ${err.message}` : String(err)).slice(0, 300);
      await db
        .update(subscription)
        .set({ providerCancelError: message, updatedAt: now })
        .where(eq(subscription.id, row.id));
      await db.insert(auditLog).values({
        actor: "system:billing",
        action: "billing.provider_cancel_failed",
        target,
        meta: { provider: provider.id, attempts: row.attempts + 1, error: message },
      });
      report.failed++;
    }
  }
  return report;
}
