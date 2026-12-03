import { and, eq } from "drizzle-orm";
import type { Db } from "../../../server/db/connect";
import { newsletterBroadcast } from "../../../server/db/schema";
import { maskEmail } from "../../email";
import type { Audience, SegmentDiff } from "../list-sync";

// The broadcast's database guards (T-041), used by send-issue.ts before anything reaches Resend:
//
//   claimBroadcast   one `newsletter_broadcast` row per (issue slug, audience), inserted before the broadcast is
//                    created; a second run for the same key is refused. Only a row marked `failed` (Resend refused
//                    before anything was sent) can be claimed again.
//   describeDiff     the segment-vs-database difference, printable in CI logs (addresses masked)

export type Claim = { ok: true; id: string } | { ok: false; reason: string };

export async function claimBroadcast(db: Db, issueSlug: string, audience: Audience): Promise<Claim> {
  const [inserted] = await db
    .insert(newsletterBroadcast)
    .values({ issueSlug, audience, status: "sending" })
    .onConflictDoNothing({ target: [newsletterBroadcast.issueSlug, newsletterBroadcast.audience] })
    .returning({ id: newsletterBroadcast.id });
  if (inserted) return { ok: true, id: inserted.id };
  const [retried] = await db
    .update(newsletterBroadcast)
    .set({ status: "sending", error: null })
    .where(
      and(
        eq(newsletterBroadcast.issueSlug, issueSlug),
        eq(newsletterBroadcast.audience, audience),
        eq(newsletterBroadcast.status, "failed")
      )
    )
    .returning({ id: newsletterBroadcast.id });
  if (retried) return { ok: true, id: retried.id };
  const [existing] = await db
    .select({ status: newsletterBroadcast.status, resendBroadcastId: newsletterBroadcast.resendBroadcastId })
    .from(newsletterBroadcast)
    .where(and(eq(newsletterBroadcast.issueSlug, issueSlug), eq(newsletterBroadcast.audience, audience)));
  return {
    ok: false,
    reason:
      existing?.status === "sent"
        ? `${issueSlug} was already broadcast to the ${audience} audience (Resend ${existing.resendBroadcastId ?? "?"}); refusing to send it twice`
        : `a broadcast of ${issueSlug} to the ${audience} audience is already in progress or ended without confirmation; check the Resend dashboard, then mark the newsletter_broadcast row failed only if nothing was sent`,
  };
}

/** Resend refused before anything was sent: the key may be claimed again. */
export async function markBroadcastFailed(db: Db, id: string, error: string) {
  await db
    .update(newsletterBroadcast)
    .set({ status: "failed", error: error.slice(0, 500) })
    .where(eq(newsletterBroadcast.id, id));
}

/** The send call's outcome is unknown (it may have gone out): keep `sending`, which refuses a re-run. */
export async function markBroadcastUnconfirmed(db: Db, id: string, resendBroadcastId: string, error: string) {
  await db
    .update(newsletterBroadcast)
    .set({ resendBroadcastId, error: error.slice(0, 500) })
    .where(eq(newsletterBroadcast.id, id));
}

export async function markBroadcastSent(db: Db, id: string, resendBroadcastId: string, recipients: number) {
  await db
    .update(newsletterBroadcast)
    .set({ status: "sent", resendBroadcastId, recipients, sentAt: new Date(), error: null })
    .where(eq(newsletterBroadcast.id, id));
}

/** A diff as lines for the workflow log: counts, then masked addresses (at most `max` of each). */
export function describeDiff(diff: SegmentDiff, max = 50): string {
  const lines = [
    `segment for the ${diff.audience} audience does not match the database: ${diff.expected} confirmed subscriber(s), ${diff.actual} subscribed contact(s) in the segment`,
  ];
  if (diff.missing.length) {
    lines.push(`  missing from the segment (${diff.missing.length}):`);
    for (const e of diff.missing.slice(0, max)) lines.push(`    - ${maskEmail(e)}`);
  }
  if (diff.extra.length) {
    lines.push(`  in the segment without a confirmed subscription (${diff.extra.length}):`);
    for (const e of diff.extra.slice(0, max)) lines.push(`    + ${maskEmail(e.email)}`);
  }
  lines.push("Run the newsletter sync (scripts/billing-jobs.ts newsletter.reconcile, then newsletter.sync) and retry.");
  return lines.join("\n");
}
