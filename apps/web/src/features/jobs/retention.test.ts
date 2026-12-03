import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import {
  auditLog,
  consentLog,
  newsletterEvent,
  newsletterSubscriber,
  newsletterSync,
  payment,
  refundRequest,
  session,
  subscription,
  user,
  verification,
  webhookEvent,
} from "@/server/db/schema";
import { createTestDatabase, testDatabaseAvailable, type TestDatabase } from "@/server/db/testing";
import { RETENTION, runRetention } from "./retention";

// T-045: every rule of the privacy page's retention table that the database enforces, against Postgres.
const available = await testDatabaseAvailable();
const DAY = 86_400_000;

describe.skipIf(!available)("retention clean-up (integration)", () => {
  let tdb: TestDatabase;
  const now = new Date();
  const daysAgo = (d: number) => new Date(now.getTime() - d * DAY);

  beforeAll(async () => {
    tdb = await createTestDatabase();
  });
  afterAll(async () => {
    await tdb?.drop();
  });

  it("deletes or clears exactly what is past its period, and a second run does nothing", async () => {
    const db = tdb.db;
    const [u] = await db.insert(user).values({ name: "R", email: "r@example.com" }).returning({ id: user.id });
    const s = (token: string, created: number, expires: number, ip: string | null = "198.51.100.7") => ({
      token,
      userId: u.id,
      createdAt: daysAgo(created),
      expiresAt: new Date(now.getTime() + expires * DAY),
      ipAddress: ip,
    });
    await db.insert(session).values([s("expired", 40, -1), s("old-live", 31, 5), s("fresh", 2, 28)]);
    await db.insert(verification).values([
      { identifier: "a", value: "x", expiresAt: daysAgo(1) },
      { identifier: "b", value: "y", expiresAt: new Date(now.getTime() + DAY) },
    ]);

    const sub = (email: string, status: "pending" | "active", created: number, confirmed: boolean) => ({
      email,
      status,
      createdAt: daysAgo(created),
      confirmationSentAt: daysAgo(created),
      confirmedAt: confirmed ? daysAgo(created + 10) : null,
    });
    const subs = await db
      .insert(newsletterSubscriber)
      .values([
        sub("never-confirmed@example.com", "pending", 31, false),
        sub("recent-pending@example.com", "pending", 29, false),
        sub("came-back@example.com", "pending", 31, true),
        sub("active-old@example.com", "active", 400, true),
      ])
      .returning({ id: newsletterSubscriber.id, email: newsletterSubscriber.email });
    const id = (email: string) => subs.find((x) => x.email === email)!.id;
    await db.insert(newsletterSync).values({ subscriberId: id("never-confirmed@example.com") });
    await db.insert(newsletterEvent).values([
      { subscriberId: id("active-old@example.com"), issueSlug: "old", type: "opened", at: daysAgo(366) },
      { subscriberId: id("active-old@example.com"), issueSlug: "new", type: "opened", at: daysAgo(300) },
    ]);
    await db.insert(webhookEvent).values([
      { provider: "dodo", eventId: "old", type: "x", payload: {}, receivedAt: daysAgo(91) },
      { provider: "dodo", eventId: "new", type: "x", payload: {}, receivedAt: daysAgo(89) },
    ]);
    await db.insert(consentLog).values([
      { kind: "terms", textVersion: "v1", subjectHash: "h1:old", subjectDeletedAt: daysAgo(3 * 365 + 1) },
      { kind: "terms", textVersion: "v1", subjectHash: "h1:new", subjectDeletedAt: daysAgo(3 * 365 - 1) },
      { kind: "terms", textVersion: "v1", userId: u.id, at: daysAgo(4000) },
    ]);

    // Refund and withdrawal requests (T-044): closed more than 3 years ago → deleted; closed recently, or still
    // open however old → kept.
    await db.insert(refundRequest).values([
      { kind: "guarantee", status: "refunded", guaranteeEligible: true, note: "old", closedAt: daysAgo(3 * 365 + 1) },
      { kind: "other", status: "declined", guaranteeEligible: false, note: "recent", closedAt: daysAgo(3 * 365 - 1) },
      { kind: "withdrawal", guaranteeEligible: false, note: "open", createdAt: daysAgo(4000) },
    ]);

    // Billing records (A2): payments 8 years after their last change; subscriptions only once the account is gone.
    const billingAge = RETENTION.billingRecordDays;
    const subRow = (providerSubscriptionId: string, userId: string | null, days: number) => ({
      userId,
      provider: "dodo" as const,
      providerSubscriptionId,
      plan: "pro_monthly" as const,
      status: "cancelled" as const,
      currency: "USD",
      amountMinor: 900,
      updatedAt: daysAgo(days),
    });
    await db
      .insert(subscription)
      .values([
        subRow("orphan-old", null, billingAge + 1),
        subRow("orphan-recent", null, billingAge - 1),
        subRow("live-account-old", u.id, billingAge + 400),
      ]);
    const payRow = (providerPaymentId: string, days: number) => ({
      provider: "dodo" as const,
      providerPaymentId,
      status: "succeeded" as const,
      currency: "USD",
      amountMinor: 900,
      createdAt: daysAgo(days + 30),
      updatedAt: daysAgo(days),
    });
    await db.insert(payment).values([payRow("pay-old", billingAge + 1), payRow("pay-recent", billingAge - 1)]);

    // audit_log (A3): 13 months, by the database clock.
    await db.execute(sql`
      insert into audit_log (id, actor, action, at) values
        (${crypto.randomUUID()}, 'system:test', 'old', now() - interval '13 months' - interval '1 day'),
        (${crypto.randomUUID()}, 'system:test', 'kept', now() - interval '13 months' + interval '1 day')`);

    expect(await runRetention(db, now)).toEqual({
      expiredSessions: 1,
      expiredVerifications: 1,
      sessionIpsCleared: 1,
      unconfirmedSubscribers: 1,
      lapsedResubscriptions: 1,
      webhookEvents: 1,
      newsletterEvents: 1,
      consentRecords: 1,
      refundRequests: 1,
      payments: 1,
      orphanedSubscriptions: 1,
      auditLogEntries: 1,
    });
    expect((await db.select().from(auditLog)).map((a) => a.action)).toEqual(["kept"]);
    expect((await db.select().from(payment)).map((p) => p.providerPaymentId)).toEqual(["pay-recent"]);
    expect((await db.select().from(subscription)).map((x) => x.providerSubscriptionId).sort()).toEqual([
      "live-account-old",
      "orphan-recent",
    ]);
    expect((await db.select().from(refundRequest)).map((r) => r.note).sort()).toEqual(["open", "recent"]);

    const sessions = await db.select().from(session);
    expect(sessions.map((x) => [x.token, x.ipAddress]).sort()).toEqual([
      ["fresh", "198.51.100.7"],
      ["old-live", null],
    ]);
    expect((await db.select().from(verification)).map((v) => v.identifier)).toEqual(["b"]);
    const left = await db.select().from(newsletterSubscriber);
    expect(left.map((x) => [x.email, x.status]).sort()).toEqual([
      ["active-old@example.com", "active"],
      ["came-back@example.com", "unsubscribed"],
      ["recent-pending@example.com", "pending"],
    ]);
    expect(await db.select().from(newsletterSync)).toEqual([]);
    expect((await db.select().from(newsletterEvent)).map((e) => e.issueSlug)).toEqual(["new"]);
    expect((await db.select().from(webhookEvent)).map((e) => e.eventId)).toEqual(["new"]);
    // A consent row of a live account is never aged out; one of a deleted account after 3 years.
    const consents = await db.select().from(consentLog);
    expect(consents.map((c) => c.subjectHash ?? "live").sort()).toEqual(["h1:new", "live"]);
    expect((await db.select().from(consentLog).where(eq(consentLog.userId, u.id))).length).toBe(1);

    expect(Object.values(await runRetention(db, now)).every((n) => n === 0)).toBe(true);
  });

  it("states the periods the privacy page promises", () => {
    expect(RETENTION).toEqual({
      sessionIpDays: 30,
      unconfirmedSubscriberDays: 30,
      webhookEventDays: 90,
      newsletterEventDays: 365,
      consentAfterDeletionDays: 1095,
      refundRequestAfterCloseDays: 1095,
      billingRecordDays: 2922,
      auditLogMonths: 13,
    });
  });
});
