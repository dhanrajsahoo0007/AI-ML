import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { MemoryContacts } from "@/features/email";
import { entitlement, newsletterBroadcast, newsletterSubscriber, newsletterSync, user } from "@/server/db/schema";
import { createTestDatabase, testDatabaseAvailable, type TestDatabase } from "@/server/db/testing";
import {
  inSync,
  processNewsletterSync,
  queueSync,
  reconcileSegments,
  segmentDiff,
  syncOp,
  syncRetryAfterMs,
} from "./list-sync";
import { processResendEvent, resendEventSchema } from "./resend-webhook";
import { claimBroadcast, describeDiff, markBroadcastFailed, markBroadcastSent } from "./send/broadcast-guard";
import { PostgresNewsletterStore } from "./store-postgres";

const SEGMENTS = { all: "seg_all", pro: "seg_pro" };

describe("syncOp", () => {
  const base = { email: "a@example.com", status: "active" as const, resendContactId: null, pro: false };

  it("puts an active subscriber in the main segment, and a Pro reader in both", () => {
    expect(syncOp(base, SEGMENTS)).toEqual({
      kind: "subscribe",
      email: "a@example.com",
      contactId: null,
      want: ["seg_all"],
      managed: ["seg_all", "seg_pro"],
    });
    expect(syncOp({ ...base, pro: true }, SEGMENTS)).toMatchObject({ want: ["seg_all", "seg_pro"] });
    expect(syncOp({ ...base, pro: true }, { all: "seg_all", pro: null })).toMatchObject({ want: ["seg_all"] });
  });

  it.each(["pending", "unsubscribed", "bounced", "complained"] as const)("unsubscribes a %s subscriber", (status) => {
    expect(syncOp({ ...base, status }, SEGMENTS)).toEqual({ kind: "unsubscribe", ref: "a@example.com" });
    expect(syncOp({ ...base, status, resendContactId: "ct_1" }, SEGMENTS)).toEqual({
      kind: "unsubscribe",
      ref: "ct_1",
    });
  });

  it("deletes the contact of an anonymised subscriber (account deleted)", () => {
    expect(syncOp({ ...base, email: null, resendContactId: "ct_1" }, SEGMENTS)).toEqual({
      kind: "forget",
      contactId: "ct_1",
    });
    expect(syncOp({ ...base, email: null }, SEGMENTS)).toEqual({ kind: "none" });
  });

  it("backs off from a minute up to six hours", () => {
    expect(syncRetryAfterMs(1)).toBe(60_000);
    expect(syncRetryAfterMs(3)).toBe(240_000);
    expect(syncRetryAfterMs(20)).toBe(6 * 3600_000);
  });
});

const available = await testDatabaseAvailable();

describe.skipIf(!available)("newsletter list sync (integration)", () => {
  let tdb: TestDatabase;
  let store: PostgresNewsletterStore;
  beforeAll(async () => {
    tdb = await createTestDatabase();
    store = new PostgresNewsletterStore(tdb.db);
  });
  afterAll(async () => {
    await tdb?.drop();
  });

  const queued = async (id: string) =>
    (await tdb.db.select().from(newsletterSync).where(eq(newsletterSync.subscriberId, id)))[0];
  const confirmed = async (email: string) => {
    const { subscriber } = await store.upsertPending({ email, source: "archive" });
    // A pending sign-up is not pushed: nobody unconfirmed reaches Resend.
    expect(await queued(subscriber.id)).toBeUndefined();
    await store.confirm(subscriber.id, { consentVersion: "2026-11-07" });
    return subscriber.id;
  };
  let n = 0;
  const contactEvent = (type: string, data: Record<string, unknown>) =>
    processResendEvent(tdb.db, {
      eventId: `msg_contact_${++n}`,
      event: resendEventSchema.parse({ type, created_at: new Date().toISOString(), data }),
    });

  it("confirm → queued in the same transaction → pushed: the contact is subscribed and in the segment", async () => {
    const port = new MemoryContacts();
    const id = await confirmed("reader1@example.com");
    expect(await queued(id)).toMatchObject({ attempts: 0 });
    expect(await processNewsletterSync(tdb.db, port, SEGMENTS)).toEqual({ pushed: 1, failed: 0 });
    expect(await queued(id)).toBeUndefined();
    const [row] = await tdb.db.select().from(newsletterSubscriber).where(eq(newsletterSubscriber.id, id));
    const contact = port.contacts.get(row.resendContactId!);
    expect(contact).toMatchObject({ email: "reader1@example.com", unsubscribed: false });
    expect([...contact!.segments]).toEqual(["seg_all"]);
    // Idempotent: nothing left to push.
    expect(await processNewsletterSync(tdb.db, port, SEGMENTS)).toEqual({ pushed: 0, failed: 0 });
  });

  it("an unsubscribe here reaches Resend; an unsubscribe at Resend reaches the database", async () => {
    const port = new MemoryContacts();
    const a = await confirmed("both-ways-a@example.com");
    const b = await confirmed("both-ways-b@example.com");
    await processNewsletterSync(tdb.db, port, SEGMENTS);

    // Ours → Resend.
    await store.unsubscribe(a);
    await processNewsletterSync(tdb.db, port, SEGMENTS);
    const [rowA] = await tdb.db.select().from(newsletterSubscriber).where(eq(newsletterSubscriber.id, a));
    expect(port.contacts.get(rowA.resendContactId!)?.unsubscribed).toBe(true);

    // Resend → ours: the broadcast's unsubscribe link sets the contact unsubscribed (contact.updated).
    const [rowB] = await tdb.db.select().from(newsletterSubscriber).where(eq(newsletterSubscriber.id, b));
    expect(
      await contactEvent("contact.updated", {
        id: rowB.resendContactId,
        email: "both-ways-b@example.com",
        unsubscribed: true,
        segment_ids: ["seg_all"],
      })
    ).toBe("processed");
    expect((await store.findByEmail("both-ways-b@example.com"))?.status).toBe("unsubscribed");
    expect((await store.consentHistory(b)).map((c) => c.event)).toEqual(["opt-in", "withdrawn"]);
    // An update that doesn't unsubscribe, or a resubscribe at Resend, never re-subscribes anyone here.
    expect(await contactEvent("contact.updated", { id: rowB.resendContactId, unsubscribed: false })).toBe("ignored");
    expect((await store.findByEmail("both-ways-b@example.com"))?.status).toBe("unsubscribed");
  });

  it("a contact deleted at Resend unsubscribes the subscriber; bounces and complaints are pushed too", async () => {
    const port = new MemoryContacts();
    const c = await confirmed("deleted-at-resend@example.com");
    await processNewsletterSync(tdb.db, port, SEGMENTS);
    expect(await contactEvent("contact.deleted", { email: "deleted-at-resend@example.com" })).toBe("processed");
    expect((await store.findByEmail("deleted-at-resend@example.com"))?.status).toBe("unsubscribed");
    expect(await queued(c)).toBeDefined();

    const d = await confirmed("bounces@example.com");
    await processNewsletterSync(tdb.db, port, SEGMENTS);
    await store.suppress("bounces@example.com", "bounced");
    expect(await queued(d)).toBeDefined();
    await processNewsletterSync(tdb.db, port, SEGMENTS);
    const [row] = await tdb.db.select().from(newsletterSubscriber).where(eq(newsletterSubscriber.id, d));
    expect(port.contacts.get(row.resendContactId!)?.unsubscribed).toBe(true);
  });

  it("a Resend outage keeps the row queued with its error and a backoff, then the retry succeeds", async () => {
    const port = new MemoryContacts();
    port.failing = true;
    const id = await confirmed("outage@example.com");
    const t0 = new Date(Date.now() + 1000);
    expect(await processNewsletterSync(tdb.db, port, SEGMENTS, { now: t0 })).toMatchObject({ failed: 1 });
    expect(await queued(id)).toMatchObject({ attempts: 1, lastError: expect.stringMatching(/503/) });
    port.failing = false;
    // Not due yet; the request-time push only takes fresh rows.
    expect(await processNewsletterSync(tdb.db, port, SEGMENTS, { now: t0 })).toEqual({ pushed: 0, failed: 0 });
    const later = new Date(t0.getTime() + syncRetryAfterMs(1) + 1);
    expect(await processNewsletterSync(tdb.db, port, SEGMENTS, { now: later, onlyFresh: true })).toEqual({
      pushed: 0,
      failed: 0,
    });
    expect(await processNewsletterSync(tdb.db, port, SEGMENTS, { now: later })).toMatchObject({ pushed: 1 });
    expect(await queued(id)).toBeUndefined();
  });

  it("the broadcast check finds a mismatch, prints it masked, and reconciliation fixes it", async () => {
    const port = new MemoryContacts();
    // Everything confirmed so far is pushed to this fresh port.
    for (const { id } of await tdb.db.select({ id: newsletterSubscriber.id }).from(newsletterSubscriber)) {
      await queueSync(tdb.db, id);
    }
    await processNewsletterSync(tdb.db, port, SEGMENTS);
    expect(inSync(await segmentDiff(tdb.db, port, SEGMENTS, "all"))).toBe(true);

    // Drift: a stranger added by hand at Resend, and a confirmed reader removed from the segment.
    const stranger = await port.upsert({ email: "stranger@example.com", unsubscribed: false });
    await port.addToSegment(stranger, "seg_all");
    const [reader] = await tdb.db
      .select()
      .from(newsletterSubscriber)
      .where(eq(newsletterSubscriber.email, "reader1@example.com"));
    await port.removeFromSegment(reader.resendContactId!, "seg_all");

    const diff = await segmentDiff(tdb.db, port, SEGMENTS, "all");
    expect(inSync(diff)).toBe(false);
    expect(diff.missing).toEqual(["reader1@example.com"]);
    expect(diff.extra.map((e) => e.email)).toEqual(["stranger@example.com"]);
    const printed = describeDiff(diff);
    expect(printed).toMatch(/r\*\*\*@example\.com/);
    expect(printed).not.toMatch(/reader1@|stranger@/);

    expect(await reconcileSegments(tdb.db, port, SEGMENTS)).toEqual({ queued: 1, removed: 1 });
    await processNewsletterSync(tdb.db, port, SEGMENTS);
    expect(inSync(await segmentDiff(tdb.db, port, SEGMENTS, "all"))).toBe(true);
  });

  it("Pro readers are in the Pro segment only while their entitlement lasts", async () => {
    const port = new MemoryContacts();
    const [u] = await tdb.db
      .insert(user)
      .values({ name: "Pro Reader", email: "pro-reader@example.com" })
      .returning({ id: user.id });
    await tdb.db
      .insert(entitlement)
      .values({ userId: u.id, tier: "pro", validUntil: new Date(Date.now() + 86_400_000) });
    const { subscriber } = await store.subscribeVerified({
      email: "pro-reader@example.com",
      userId: u.id,
      source: "account",
      consentVersion: "2026-11-07",
    });
    await processNewsletterSync(tdb.db, port, SEGMENTS);
    const contactOf = async () => {
      const [row] = await tdb.db.select().from(newsletterSubscriber).where(eq(newsletterSubscriber.id, subscriber.id));
      return port.contacts.get(row.resendContactId!)!;
    };
    expect([...(await contactOf()).segments].sort()).toEqual(["seg_all", "seg_pro"]);
    expect((await segmentDiff(tdb.db, port, SEGMENTS, "pro")).missing).toEqual([]);

    // The entitlement lapses: the daily reconcile notices and the push takes them out of the Pro segment.
    await tdb.db.update(entitlement).set({ tier: "free" }).where(eq(entitlement.userId, u.id));
    expect(inSync(await segmentDiff(tdb.db, port, SEGMENTS, "pro"))).toBe(false);
    await reconcileSegments(tdb.db, port, SEGMENTS);
    await processNewsletterSync(tdb.db, port, SEGMENTS);
    expect([...(await contactOf()).segments]).toEqual(["seg_all"]);
    expect(inSync(await segmentDiff(tdb.db, port, SEGMENTS, "pro"))).toBe(true);
  });

  it("an issue can be broadcast to an audience once; a refused create may be claimed again", async () => {
    const first = await claimBroadcast(tdb.db, "issue-one", "all");
    expect(first.ok).toBe(true);
    expect(await claimBroadcast(tdb.db, "issue-one", "all")).toMatchObject({ ok: false });
    // Another audience is another broadcast.
    expect((await claimBroadcast(tdb.db, "issue-one", "pro")).ok).toBe(true);

    if (!first.ok) throw new Error("unreachable");
    await markBroadcastFailed(tdb.db, first.id, "Resend /broadcasts responded 422");
    const retry = await claimBroadcast(tdb.db, "issue-one", "all");
    expect(retry).toEqual({ ok: true, id: first.id });
    await markBroadcastSent(tdb.db, first.id, "bc_1", 3);
    const refused = await claimBroadcast(tdb.db, "issue-one", "all");
    expect(refused).toMatchObject({ ok: false, reason: expect.stringMatching(/already broadcast.*bc_1/) });
    const rows = await tdb.db.select().from(newsletterBroadcast).where(eq(newsletterBroadcast.issueSlug, "issue-one"));
    expect(rows).toHaveLength(2);

    // Concurrent claims: exactly one wins.
    const results = await Promise.all([1, 2, 3].map(() => claimBroadcast(tdb.db, "issue-two", "all")));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });
});
