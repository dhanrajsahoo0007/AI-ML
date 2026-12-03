import { and, asc, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";
import type { Db } from "../../server/db/connect";
import { currentEntitlement, newsletterSubscriber, newsletterSync } from "../../server/db/schema";
import type { ContactsPort } from "../email";

// Newsletter list sync (T-041). Postgres is the source of truth for consent; Resend's contacts and segments are
// what Broadcasts go to. This module keeps them equal:
//
//   1. a status change (confirm, signed-in subscribe, unsubscribe, bounce, complaint, account deletion) writes a
//      `newsletter_sync` row in the same transaction (queueSync); the user's request never waits on Resend
//   2. processNewsletterSync() pushes each queued subscriber's *current* state (so a retry or a replay is
//      harmless): active → contact subscribed and in the right segments; anything else → contact unsubscribed;
//      an anonymised subscriber (account deleted) → contact deleted. A failure stays queued with a backoff; the
//      scheduled jobs (features/jobs/scheduled.ts) retry it
//   3. segmentDiff() compares the database's confirmed subscribers with a segment; the broadcast script aborts on
//      any difference, and reconcileSegments() (daily) queues the subscribers that drifted
//   4. Resend → us: `contact.updated` (unsubscribed) and `contact.deleted` webhooks unsubscribe the subscriber
//      (resend-webhook.ts)
//
// No `server-only` here: the scheduled jobs (Worker bundle) and the send script (plain Node) import it.

/** A drizzle database or an open transaction. */
type Queryable = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

/** The Resend segments Broadcasts go to: everyone, and Pro readers (`audience: pro` issues). */
export interface Segments {
  all: string;
  pro: string | null;
}

export type Audience = "all" | "pro";

/** Segments from RESEND_SEGMENT_ID / RESEND_PRO_SEGMENT_ID, or null when the main one isn't set. */
export function segmentsFrom(env: { RESEND_SEGMENT_ID?: string; RESEND_PRO_SEGMENT_ID?: string }): Segments | null {
  return env.RESEND_SEGMENT_ID ? { all: env.RESEND_SEGMENT_ID, pro: env.RESEND_PRO_SEGMENT_ID || null } : null;
}

/** Queues a subscriber for a push (inside the caller's transaction). Re-queueing resets the backoff. */
export async function queueSync(db: Queryable, subscriberId: string, now: Date = new Date()): Promise<void> {
  await db
    .insert(newsletterSync)
    .values({ subscriberId, queuedAt: now, attempts: 0, nextAttemptAt: now, lastError: null })
    .onConflictDoUpdate({
      target: newsletterSync.subscriberId,
      set: { queuedAt: now, attempts: 0, nextAttemptAt: now, lastError: null },
    });
}

export interface SubscriberState {
  email: string | null;
  status: "pending" | "active" | "unsubscribed" | "bounced" | "complained";
  resendContactId: string | null;
  /** The linked account has Pro now. */
  pro: boolean;
}

export type SyncOp =
  | { kind: "none" }
  | { kind: "forget"; contactId: string }
  | { kind: "subscribe"; email: string; contactId: string | null; want: string[]; managed: string[] }
  | { kind: "unsubscribe"; ref: string };

/** What the contact at Resend should become (pure). */
export function syncOp(state: SubscriberState, segments: Segments): SyncOp {
  if (state.email === null)
    return state.resendContactId ? { kind: "forget", contactId: state.resendContactId } : { kind: "none" };
  if (state.status === "active") {
    const managed = segments.pro ? [segments.all, segments.pro] : [segments.all];
    const want = state.pro && segments.pro ? [segments.all, segments.pro] : [segments.all];
    return { kind: "subscribe", email: state.email, contactId: state.resendContactId, want, managed };
  }
  return { kind: "unsubscribe", ref: state.resendContactId ?? state.email };
}

async function loadState(db: Queryable, subscriberId: string): Promise<SubscriberState | null> {
  const [row] = await db
    .select({
      email: newsletterSubscriber.email,
      status: newsletterSubscriber.status,
      resendContactId: newsletterSubscriber.resendContactId,
      tier: currentEntitlement.tier,
    })
    .from(newsletterSubscriber)
    .leftJoin(currentEntitlement, eq(currentEntitlement.userId, newsletterSubscriber.userId))
    .where(eq(newsletterSubscriber.id, subscriberId))
    .limit(1);
  if (!row) return null;
  return { email: row.email, status: row.status, resendContactId: row.resendContactId, pro: row.tier === "pro" };
}

async function apply(db: Queryable, port: ContactsPort, subscriberId: string, op: SyncOp): Promise<string> {
  switch (op.kind) {
    case "none":
      return "none";
    case "forget":
      await port.remove(op.contactId);
      await db
        .update(newsletterSubscriber)
        .set({ resendContactId: null })
        .where(eq(newsletterSubscriber.id, subscriberId));
      return "forgotten";
    case "unsubscribe":
      await port.unsubscribe(op.ref);
      return "unsubscribed";
    case "subscribe": {
      const id = await port.upsert({ email: op.email, contactId: op.contactId, unsubscribed: false });
      if (id !== op.contactId) {
        await db
          .update(newsletterSubscriber)
          .set({ resendContactId: id })
          .where(eq(newsletterSubscriber.id, subscriberId));
      }
      const current = new Set(await port.segmentsOf(id));
      for (const segment of op.want) if (!current.has(segment)) await port.addToSegment(id, segment);
      for (const segment of op.managed) {
        if (!op.want.includes(segment) && current.has(segment)) await port.removeFromSegment(id, segment);
      }
      return "subscribed";
    }
  }
}

const MINUTE = 60_000;
/** Backoff after a failed push: 1 min doubling, at most 6 hours. */
export const syncRetryAfterMs = (attempts: number) => Math.min(MINUTE * 2 ** Math.max(attempts - 1, 0), 360 * MINUTE);

export interface SyncReport {
  pushed: number;
  failed: number;
}

/**
 * Pushes due queue rows (at most `limit`). `onlyFresh` takes only rows never tried, for a best-effort push right
 * after a request. Never throws for a Resend failure: the row keeps its error and is retried after the backoff.
 */
export async function processNewsletterSync(
  db: Db,
  port: ContactsPort,
  segments: Segments,
  options: { now?: Date; limit?: number; onlyFresh?: boolean } = {}
): Promise<SyncReport> {
  const now = options.now ?? new Date();
  const due = await db
    .select({ subscriberId: newsletterSync.subscriberId, attempts: newsletterSync.attempts })
    .from(newsletterSync)
    .where(and(lte(newsletterSync.nextAttemptAt, now), options.onlyFresh ? eq(newsletterSync.attempts, 0) : undefined))
    .orderBy(asc(newsletterSync.queuedAt))
    .limit(options.limit ?? 500);

  const report: SyncReport = { pushed: 0, failed: 0 };
  for (const row of due) {
    const attempts = row.attempts + 1;
    // Claim: a concurrent run that read the same row sees the count changed and skips it.
    const [claimed] = await db
      .update(newsletterSync)
      .set({ attempts, nextAttemptAt: new Date(now.getTime() + syncRetryAfterMs(attempts)) })
      .where(and(eq(newsletterSync.subscriberId, row.subscriberId), eq(newsletterSync.attempts, row.attempts)))
      .returning({ queuedAt: newsletterSync.queuedAt });
    if (!claimed) continue;
    try {
      const state = await loadState(db, row.subscriberId);
      if (state) await apply(db, port, row.subscriberId, syncOp(state, segments));
      // Done, unless the subscriber changed again meanwhile (queueSync moved queued_at): then it stays queued.
      await db
        .delete(newsletterSync)
        .where(and(eq(newsletterSync.subscriberId, row.subscriberId), eq(newsletterSync.queuedAt, claimed.queuedAt)));
      report.pushed++;
    } catch (err) {
      const message = (err instanceof Error ? `${err.name}: ${err.message}` : String(err)).slice(0, 300);
      await db
        .update(newsletterSync)
        .set({ lastError: message })
        .where(eq(newsletterSync.subscriberId, row.subscriberId));
      report.failed++;
    }
  }
  return report;
}

/** The addresses the database says belong in an audience's segment: confirmed (active) subscribers. */
export async function expectedMembers(db: Queryable, audience: Audience): Promise<string[]> {
  const base = db
    .select({ email: newsletterSubscriber.email })
    .from(newsletterSubscriber)
    .leftJoin(currentEntitlement, eq(currentEntitlement.userId, newsletterSubscriber.userId));
  const rows = await base.where(
    and(
      eq(newsletterSubscriber.status, "active"),
      isNotNull(newsletterSubscriber.email),
      audience === "pro" ? eq(currentEntitlement.tier, "pro") : undefined
    )
  );
  return rows.map((r) => r.email!).sort();
}

export interface SegmentDiff {
  audience: Audience;
  expected: number;
  actual: number;
  /** Confirmed in the database, not (subscribed) in the segment: they would miss the issue. */
  missing: string[];
  /** Subscribed in the segment without a confirmed subscription here: they must not get it. */
  extra: { email: string; contactId: string }[];
}

export async function segmentDiff(
  db: Queryable,
  port: ContactsPort,
  segments: Segments,
  audience: Audience
): Promise<SegmentDiff> {
  const segment = audience === "pro" ? segments.pro : segments.all;
  if (!segment) throw new Error(`No Resend segment is configured for the ${audience} audience`);
  const expected = await expectedMembers(db, audience);
  const actual = (await port.listSegment(segment)).filter((c) => !c.unsubscribed);
  const actualEmails = new Set(actual.map((c) => c.email));
  const expectedSet = new Set(expected);
  return {
    audience,
    expected: expected.length,
    actual: actual.length,
    missing: expected.filter((e) => !actualEmails.has(e)),
    extra: actual.filter((c) => !expectedSet.has(c.email)).map((c) => ({ email: c.email, contactId: c.id })),
  };
}

export const inSync = (d: SegmentDiff) => d.missing.length === 0 && d.extra.length === 0;

/**
 * Daily: queues every subscriber whose segment membership drifted (a Pro reader who lapsed, a contact changed by
 * hand at Resend), and takes contacts we have no subscriber for out of the segment (no consent on record).
 */
export async function reconcileSegments(
  db: Db,
  port: ContactsPort,
  segments: Segments,
  now: Date = new Date()
): Promise<{ queued: number; removed: number }> {
  let queued = 0;
  let removed = 0;
  for (const audience of segments.pro ? (["all", "pro"] as const) : (["all"] as const)) {
    const diff = await segmentDiff(db, port, segments, audience);
    const emails = [...diff.missing, ...diff.extra.map((e) => e.email)];
    const known = emails.length
      ? await db
          .select({ id: newsletterSubscriber.id, email: newsletterSubscriber.email })
          .from(newsletterSubscriber)
          .where(inArray(newsletterSubscriber.email, emails))
      : [];
    for (const s of known) {
      await queueSync(db, s.id, now);
      queued++;
    }
    const knownEmails = new Set(known.map((k) => k.email));
    for (const extra of diff.extra) {
      if (knownEmails.has(extra.email)) continue;
      await port.removeFromSegment(extra.contactId, audience === "pro" ? segments.pro! : segments.all);
      removed++;
    }
  }
  return { queued, removed };
}

/** Queue rows still failing (for the job's log line). */
export async function failingSyncCount(db: Queryable): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(newsletterSync)
    .where(isNotNull(newsletterSync.lastError));
  return row?.n ?? 0;
}
