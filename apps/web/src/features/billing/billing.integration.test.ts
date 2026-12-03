import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { POST as webhookPOST } from "@/app/api/billing/webhook/[provider]/route";
import { POST as checkoutPOST } from "@/app/api/billing/checkout/route";
import { POST as refreshPOST } from "@/app/api/entitlements/refresh/route";
import { call, cookieHeader, setupAuthTestEnv, testLoginAs } from "@/features/auth/test-helpers";
import { createDb, type Db } from "@/server/db/client";
import {
  auditLog,
  consentLog,
  customer,
  entitlement,
  newsletterSubscriber,
  newsletterSync,
  payment,
  subscription,
  webhookEvent,
} from "@/server/db/schema";
import { testDatabaseAvailable } from "@/server/db/testing";
import { keyringFromEnv, verifyEntitlement } from "@/server/edge/entitlement";
import {
  TEST_PRODUCTS,
  dodoDispute,
  dodoPayment,
  dodoRefund,
  dodoSubscription,
  envelope,
  signedHeaders,
  testWebhookSecret,
} from "../../../tests/fixtures/billing/dodo";
import { processBillingEvent } from "./apply";
import { cancelRevokedSubscriptions, retryAfterMs } from "./cancellation";
import { checkoutConsents } from "./consent";
import { checkoutSummary } from "./checkout-summary";
import type { BillingEvent } from "./events";
import { parseDodoEvent } from "./providers/dodo";
import { reconcile } from "./reconcile";
import { sendRenewalReminders } from "./reminders";
import type { PaymentProvider } from "./port";

// Billing against a real Postgres (Docker, `npm run db:up -w web`): idempotency, ordering, concurrency, the
// state machine's writes, the webhook / checkout / refresh routes, reconciliation and reminders.

const available = await testDatabaseAvailable();
const DAY = 86_400_000;
const WEBHOOK_SECRET = testWebhookSecret();
const ENT_SECRET = `k1:${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  .replace(/\+/g, "-")
  .replace(/\//g, "_")
  .replace(/=+$/, "")}`;

describe.skipIf(!available)("billing (integration)", () => {
  let env: Awaited<ReturnType<typeof setupAuthTestEnv>>;
  let db: Db;
  let n = 0;
  const uid = (p: string) => `${p}_${Date.now()}_${n++}`;

  beforeAll(async () => {
    env = await setupAuthTestEnv({
      ENTITLEMENT_SECRET: ENT_SECRET,
      DODO_WEBHOOK_SECRET: WEBHOOK_SECRET,
      ...TEST_PRODUCTS,
      PAYWALL: "on",
    });
    db = env.tdb.db;
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    await env?.teardown();
  });

  const parse = (type: string, data: unknown, at = new Date(), id = uid("msg")) =>
    parseDodoEvent(envelope(type, data, at), id, TEST_PRODUCTS);
  const process = (event: BillingEvent) => processBillingEvent(db, "dodo", event);
  const sub = (id: string) =>
    db
      .select()
      .from(subscription)
      .where(eq(subscription.providerSubscriptionId, id))
      .then((r) => r[0]);
  const ent = (userId: string) =>
    db
      .select()
      .from(entitlement)
      .where(eq(entitlement.userId, userId))
      .then((r) => r[0]);
  const freshUser = async () => {
    // The free seed user has no subscription; give each test its own by re-seeding keys is slow, so reuse it
    // and cancel whatever earlier tests left live.
    await db.update(subscription).set({ status: "expired" }).where(eq(subscription.userId, env.ids.free));
    await db
      .update(entitlement)
      .set({ tier: "free", validUntil: null, subscriptionId: null })
      .where(eq(entitlement.userId, env.ids.free));
    return env.ids.free;
  };

  it("subscribe: active → Pro until the period end, customer and audit recorded", async () => {
    const userId = await freshUser();
    const id = uid("sub");
    expect(
      await process(
        parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, customerId: `cus_${id}` }))
      )
    ).toBe("processed");
    const row = await sub(id);
    expect(row).toMatchObject({
      userId,
      status: "active",
      plan: "pro_monthly",
      currency: "USD",
      amountMinor: 900,
      country: "US",
      priceTier: "A",
    });
    expect(await ent(userId)).toMatchObject({ tier: "pro", subscriptionId: row.id });
    expect((await ent(userId)).validUntil!.getTime()).toBeGreaterThan(Date.now() + 30 * DAY);
    const [c] = await db.select().from(customer).where(eq(customer.userId, userId));
    expect(c.providerCustomerId).toBe(`cus_${id}`);
    const audits = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.target, `subscription:${row.id}`));
    expect(audits.map((a) => [a.actor, a.action])).toContainEqual(["webhook:dodo", "billing.subscription.active"]);
  });

  it("a replayed event is processed once", async () => {
    const userId = await freshUser();
    const event = parse("subscription.active", dodoSubscription({ subscriptionId: uid("sub"), userId }));
    expect(await process(event)).toBe("processed");
    const before = await ent(userId);
    expect(await process(event)).toBe("duplicate");
    expect(await ent(userId)).toEqual(before);
    const rows = await db.select().from(webhookEvent).where(eq(webhookEvent.eventId, event.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].processedAt).not.toBeNull();
    // The stored payload has no names or emails.
    expect(JSON.stringify(rows[0].payload)).not.toMatch(/@|Test Buyer/);
  });

  it("concurrent deliveries of the same event are processed exactly once", async () => {
    const userId = await freshUser();
    const id = uid("sub");
    const event = parse("subscription.active", dodoSubscription({ subscriptionId: id, userId }));
    const handles = Array.from({ length: 5 }, () => createDb({ connectionString: env.tdb.url, appEnv: "test" }));
    try {
      const results = await Promise.all(handles.map((h) => processBillingEvent(h.db, "dodo", event)));
      expect(results.filter((r) => r === "processed")).toHaveLength(1);
      expect(results.filter((r) => r === "duplicate")).toHaveLength(4);
    } finally {
      await Promise.all(handles.map((h) => h.close()));
    }
    const row = await sub(id);
    const audits = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.target, `subscription:${row.id}`), eq(auditLog.action, "billing.subscription.active")));
    expect(audits).toHaveLength(1);
  });

  it("out of order: renewed before active ends on the renewed period", async () => {
    const userId = await freshUser();
    const id = uid("sub");
    const t0 = new Date(Date.now() - 60_000);
    const renewed = parse(
      "subscription.renewed",
      dodoSubscription({ subscriptionId: id, userId, periodEndDays: 60 }),
      new Date(t0.getTime() + 30_000)
    );
    const active = parse(
      "subscription.active",
      dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 }),
      t0
    );
    await process(renewed);
    await process(active);
    const row = await sub(id);
    expect(row.status).toBe("active");
    expect(row.currentPeriodEnd!.getTime()).toBeGreaterThan(Date.now() + 59 * DAY);
    const ignored = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "billing.event_ignored"), eq(auditLog.target, `subscription:dodo:${id}`)));
    expect(ignored.map((a) => (a.meta as { reason: string }).reason)).toContain("stale");
  });

  it("out of order: a late active can't revive an expired subscription", async () => {
    const userId = await freshUser();
    const id = uid("sub");
    const t0 = new Date(Date.now() - 60_000);
    await process(
      parse(
        "subscription.expired",
        dodoSubscription({ subscriptionId: id, userId, status: "expired" }),
        new Date(t0.getTime() + 10_000)
      )
    );
    await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId }), t0));
    expect((await sub(id)).status).toBe("expired");
    expect((await ent(userId)).tier).toBe("free");
  });

  it("cancel at period end keeps Pro to the end, then cancelled in the past removes it (version bumped)", async () => {
    const userId = await freshUser();
    const id = uid("sub");
    const t = Date.now() - 60_000;
    await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId }), new Date(t)));
    const v0 = (await ent(userId)).version;
    await process(
      parse(
        "subscription.renewed",
        dodoSubscription({ subscriptionId: id, userId, cancelAtPeriodEnd: true, periodEndDays: 10 }),
        new Date(t + 1000)
      )
    );
    let e = await ent(userId);
    expect(e.tier).toBe("pro");
    expect(e.version).toBe(v0 + 1);
    expect(Math.abs(e.validUntil!.getTime() - (Date.now() + 10 * DAY))).toBeLessThan(120_000);
    await process(
      parse(
        "subscription.cancelled",
        dodoSubscription({ subscriptionId: id, userId, status: "cancelled", periodEndDays: -1 }),
        new Date(t + 2000)
      )
    );
    e = await ent(userId);
    expect(e.tier).toBe("free");
    expect(e.version).toBe(v0 + 2);
  });

  it("on_hold keeps Pro for the 7-day grace period; a renewal ends the hold", async () => {
    const userId = await freshUser();
    const id = uid("sub");
    const t = Date.now() - 60_000;
    await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId }), new Date(t)));
    await process(
      parse(
        "subscription.on_hold",
        dodoSubscription({ subscriptionId: id, userId, status: "on_hold", periodEndDays: -1 }),
        new Date(t + 1000)
      )
    );
    const held = await ent(userId);
    expect(held.tier).toBe("pro");
    expect(Math.abs(held.validUntil!.getTime() - (t + 1000 + 7 * DAY))).toBeLessThan(2000);
    // A second hold notice doesn't extend the grace period.
    await process(
      parse(
        "subscription.on_hold",
        dodoSubscription({ subscriptionId: id, userId, status: "on_hold" }),
        new Date(t + 5000)
      )
    );
    expect((await ent(userId)).validUntil).toEqual(held.validUntil);
    await process(
      parse(
        "subscription.renewed",
        dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 }),
        new Date(t + 9000)
      )
    );
    expect((await sub(id)).status).toBe("active");
  });

  it("a new live subscription supersedes the user's previous one", async () => {
    const userId = await freshUser();
    const a = uid("sub");
    const b = uid("sub");
    await process(parse("subscription.active", dodoSubscription({ subscriptionId: a, userId })));
    await process(
      parse(
        "subscription.active",
        dodoSubscription({ subscriptionId: b, userId, plan: "pro_yearly", periodEndDays: 365 })
      )
    );
    expect((await sub(a)).status).toBe("cancelled");
    expect((await sub(b)).status).toBe("active");
    expect((await ent(userId)).subscriptionId).toBe((await sub(b)).id);
    // A late expiry of the old one leaves the new one's entitlement alone.
    await process(parse("subscription.expired", dodoSubscription({ subscriptionId: a, userId, status: "expired" })));
    expect((await ent(userId)).tier).toBe("pro");
  });

  it("payments are recorded; a partial refund keeps Pro, a full refund of the only payment or a lost dispute ends it", async () => {
    const userId = await freshUser();
    const id = uid("sub");
    await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId })));
    const pay = uid("pay");
    await process(parse("payment.succeeded", dodoPayment({ paymentId: pay, subscriptionId: id, tax: 81 })));
    const [p] = await db.select().from(payment).where(eq(payment.providerPaymentId, pay));
    expect(p).toMatchObject({
      status: "succeeded",
      userId,
      amountMinor: 900,
      taxMinor: 81,
      amountUsdMinor: 900,
      method: "card",
    });

    const v = (await ent(userId)).version;
    await process(
      parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay, amount: 100, partial: true }))
    );
    expect(await ent(userId)).toMatchObject({ tier: "pro", version: v });
    expect((await sub(id)).providerCancelRequestedAt).toBeNull();
    const [kept] = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "billing.refund_access_kept"), eq(auditLog.target, `user:${userId}`)))
      .orderBy(desc(auditLog.at))
      .limit(1);
    expect(kept.meta).toMatchObject({ reason: "partial_refund", payment: `payment:dodo:${pay}` });
    // Refunding the rest of the only payment ends access and cancels.
    await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
    expect(await ent(userId)).toMatchObject({ tier: "free", version: v + 1 });
    expect((await sub(id)).providerCancelRequestedAt).not.toBeNull();
    expect((await db.select().from(payment).where(eq(payment.providerPaymentId, pay)))[0].status).toBe("refunded");
    // A further refund event on the same payment changes nothing more.
    await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
    expect(await ent(userId)).toMatchObject({ tier: "free", version: v + 1 });

    // Dispute lost on a second payment after re-subscribing.
    const id2 = uid("sub");
    await process(parse("subscription.active", dodoSubscription({ subscriptionId: id2, userId })));
    const pay2 = uid("pay");
    await process(parse("payment.succeeded", dodoPayment({ paymentId: pay2, subscriptionId: id2 })));
    await process(parse("dispute.opened", dodoDispute({ disputeId: uid("dp"), paymentId: pay2 })));
    expect((await ent(userId)).tier).toBe("pro");
    await process(parse("dispute.lost", dodoDispute({ disputeId: uid("dp"), paymentId: pay2 })));
    expect((await ent(userId)).tier).toBe("free");
    const revoked = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "billing.access_revoked"), eq(auditLog.target, `user:${userId}`)));
    expect(revoked.length).toBeGreaterThanOrEqual(2);
  });

  describe("which refunds end access (governance review A1b)", () => {
    const at = (base: Date, days: number) => new Date(base.getTime() + days * DAY);
    const refundAudit = async (userId: string) =>
      db
        .select()
        .from(auditLog)
        .where(
          and(
            eq(auditLog.target, `user:${userId}`),
            inArray(auditLog.action, ["billing.refund_access_kept", "billing.access_revoked"])
          )
        )
        .orderBy(desc(auditLog.at))
        .limit(1)
        .then((r) => r[0]);

    it("a refunded duplicate charge keeps Pro and cancels nothing; refunding the other one then ends both", async () => {
      const userId = await freshUser();
      const id = uid("sub");
      const t = new Date();
      await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 })));
      const first = uid("pay");
      const duplicate = uid("pay");
      await processBillingEvent(
        db,
        "dodo",
        parse("payment.succeeded", dodoPayment({ paymentId: first, subscriptionId: id })),
        t
      );
      await processBillingEvent(
        db,
        "dodo",
        parse("payment.succeeded", dodoPayment({ paymentId: duplicate, subscriptionId: id })),
        at(t, 0.01)
      );
      const v = (await ent(userId)).version;
      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: duplicate })));
      expect(await ent(userId)).toMatchObject({ tier: "pro", version: v });
      expect(await sub(id)).toMatchObject({ accessRevokedAt: null, providerCancelRequestedAt: null });
      expect((await refundAudit(userId)).meta).toMatchObject({
        reason: "covered_by_another_payment",
        payment: `payment:dodo:${duplicate}`,
      });
      // Renewal snapshots keep granting Pro.
      await process(parse("subscription.renewed", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 60 })));
      expect((await ent(userId)).tier).toBe("pro");
      // A guarantee refund of the remaining payment for the period ends access and cancels.
      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: first })));
      expect((await ent(userId)).tier).toBe("free");
      expect((await sub(id)).providerCancelRequestedAt).not.toBeNull();
    });

    it("refunding last period's payment keeps Pro; refunding the current period's payment ends it", async () => {
      const userId = await freshUser();
      const id = uid("sub");
      const now = new Date();
      await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 })));
      const lastMonth = uid("pay");
      const thisMonth = uid("pay");
      await processBillingEvent(
        db,
        "dodo",
        parse("payment.succeeded", dodoPayment({ paymentId: lastMonth, subscriptionId: id })),
        at(now, -30)
      );
      await processBillingEvent(
        db,
        "dodo",
        parse("payment.succeeded", dodoPayment({ paymentId: thisMonth, subscriptionId: id })),
        at(now, -1)
      );
      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: lastMonth })));
      expect((await ent(userId)).tier).toBe("pro");
      expect((await refundAudit(userId)).meta).toMatchObject({ reason: "covered_by_another_payment" });
      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: thisMonth })));
      expect((await ent(userId)).tier).toBe("free");
      expect((await refundAudit(userId)).action).toBe("billing.access_revoked");
      expect((await sub(id)).providerCancelRequestedAt).not.toBeNull();
    });

    it("a full refund of a yearly renewal ends access although last year's payment is still paid", async () => {
      const userId = await freshUser();
      const id = uid("sub");
      const now = new Date();
      await process(
        parse(
          "subscription.active",
          dodoSubscription({ subscriptionId: id, userId, plan: "pro_yearly", periodEndDays: 360 })
        )
      );
      const year1 = uid("pay");
      const year2 = uid("pay");
      await processBillingEvent(
        db,
        "dodo",
        parse("payment.succeeded", dodoPayment({ paymentId: year1, subscriptionId: id })),
        at(now, -366)
      );
      await processBillingEvent(
        db,
        "dodo",
        parse("payment.succeeded", dodoPayment({ paymentId: year2, subscriptionId: id })),
        at(now, -1)
      );
      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: year2 })));
      expect((await ent(userId)).tier).toBe("free");
      expect((await sub(id)).providerCancelRequestedAt).not.toBeNull();
    });

    it("a lost dispute on a duplicate charge still ends access", async () => {
      const userId = await freshUser();
      const id = uid("sub");
      await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 })));
      const a = uid("pay");
      const b = uid("pay");
      await process(parse("payment.succeeded", dodoPayment({ paymentId: a, subscriptionId: id })));
      await process(parse("payment.succeeded", dodoPayment({ paymentId: b, subscriptionId: id })));
      await process(parse("dispute.lost", dodoDispute({ disputeId: uid("dp"), paymentId: b })));
      expect((await ent(userId)).tier).toBe("free");
      expect((await sub(id)).providerCancelRequestedAt).not.toBeNull();
    });
  });

  describe("a refund or lost dispute cancels the subscription at the provider (T-043)", () => {
    type Snap = Extract<BillingEvent, { kind: "subscription" }>["subscription"];
    // Earlier tests leave refunded subscriptions with a pending cancel: settle them so each test sees only its own.
    beforeEach(async () => {
      await db
        .update(subscription)
        .set({ providerCancelledAt: new Date() })
        .where(and(isNotNull(subscription.providerCancelRequestedAt), isNull(subscription.providerCancelledAt)));
    });
    /** A provider double: records cancel calls, reports `status` for every subscription, can be made to fail. */
    const fakeProvider = (status: Snap["status"] = "active") => {
      const state = { status, cancels: [] as string[], fail: false };
      const provider = {
        id: "dodo" as const,
        getSubscription: async (id: string) => {
          if (state.fail) throw new Error("Dodo GET /subscriptions failed with 503");
          return { providerSubscriptionId: id, status: state.status } as Snap;
        },
        cancel: async (id: string) => {
          if (state.fail) throw new Error("Dodo PATCH /subscriptions failed with 503");
          state.cancels.push(id);
          state.status = "cancelled";
        },
      };
      return { state, provider };
    };
    const subscribeAndPay = async (userId: string) => {
      const id = uid("sub");
      await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 })));
      const pay = uid("pay");
      await process(parse("payment.succeeded", dodoPayment({ paymentId: pay, subscriptionId: id })));
      return { id, pay };
    };

    it("a guarantee refund revokes access, requests the cancel, and cancels exactly once", async () => {
      const userId = await freshUser();
      const { id, pay } = await subscribeAndPay(userId);
      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
      expect((await ent(userId)).tier).toBe("free");
      const row = await sub(id);
      expect(row.accessRevokedAt).not.toBeNull();
      expect(row.providerCancelRequestedAt).not.toBeNull();
      expect(row.providerCancelledAt).toBeNull();

      const { state, provider } = fakeProvider();
      expect(await cancelRevokedSubscriptions(db, provider)).toEqual({ cancelled: 1, alreadyEnded: 0, failed: 0 });
      expect(state.cancels).toEqual([id]);
      expect((await sub(id)).providerCancelledAt).not.toBeNull();
      // Idempotent: a second run (the scheduled retry) calls nothing.
      expect(await cancelRevokedSubscriptions(db, provider)).toEqual({ cancelled: 0, alreadyEnded: 0, failed: 0 });
      expect(state.cancels).toEqual([id]);
      const audits = await db
        .select()
        .from(auditLog)
        .where(eq(auditLog.target, `subscription:${row.id}`));
      expect(audits.map((a) => a.action)).toContain("billing.provider_cancelled");
    });

    it("the provider's own cancelled webhook can't hand back Pro for the refunded period", async () => {
      const userId = await freshUser();
      const { id, pay } = await subscribeAndPay(userId);
      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
      // Dodo reports the cancellation with the period end still 30 days ahead.
      await process(
        parse(
          "subscription.cancelled",
          dodoSubscription({ subscriptionId: id, userId, status: "cancelled", periodEndDays: 30 })
        )
      );
      expect(await ent(userId)).toMatchObject({ tier: "free" });
      const row = await sub(id);
      expect(row.status).toBe("cancelled");
      // The webhook confirmed the cancellation: nothing is left for the job to call.
      expect(row.providerCancelledAt).not.toBeNull();
      const { state, provider } = fakeProvider();
      await cancelRevokedSubscriptions(db, provider);
      expect(state.cancels).toEqual([]);
      // A late renewal snapshot of the revoked subscription doesn't grant Pro either.
      await process(parse("subscription.renewed", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 60 })));
      expect((await ent(userId)).tier).toBe("free");
    });

    it("a lost dispute cancels too; a subscription already ended at the provider is not cancelled again", async () => {
      const userId = await freshUser();
      const { id, pay } = await subscribeAndPay(userId);
      await process(parse("dispute.opened", dodoDispute({ disputeId: uid("dp"), paymentId: pay })));
      expect((await sub(id)).providerCancelRequestedAt).toBeNull();
      await process(parse("dispute.lost", dodoDispute({ disputeId: uid("dp"), paymentId: pay })));
      expect((await sub(id)).providerCancelRequestedAt).not.toBeNull();
      const { state, provider } = fakeProvider("cancelled");
      expect(await cancelRevokedSubscriptions(db, provider)).toEqual({ cancelled: 0, alreadyEnded: 1, failed: 0 });
      expect(state.cancels).toEqual([]);
      expect((await sub(id)).providerCancelledAt).not.toBeNull();
    });

    it("a provider failure keeps the revocation, is recorded, and is retried after the backoff", async () => {
      const userId = await freshUser();
      const { id, pay } = await subscribeAndPay(userId);
      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
      const { state, provider } = fakeProvider();
      state.fail = true;
      const t0 = new Date();
      expect(await cancelRevokedSubscriptions(db, provider, { now: t0 })).toMatchObject({ failed: 1 });
      expect((await ent(userId)).tier).toBe("free");
      expect(await sub(id)).toMatchObject({ providerCancelAttempts: 1, providerCancelledAt: null });
      expect((await sub(id)).providerCancelError).toMatch(/503/);
      // The webhook route only tries fresh rows; the scheduled job waits for the backoff.
      state.fail = false;
      expect(await cancelRevokedSubscriptions(db, provider, { now: t0, onlyFresh: true })).toMatchObject({
        cancelled: 0,
      });
      expect(await cancelRevokedSubscriptions(db, provider, { now: new Date(t0.getTime() + 1000) })).toMatchObject({
        cancelled: 0,
      });
      const later = new Date(t0.getTime() + retryAfterMs(1) + 1000);
      expect(await cancelRevokedSubscriptions(db, provider, { now: later })).toMatchObject({ cancelled: 1 });
      expect(state.cancels).toEqual([id]);
      expect(await sub(id)).toMatchObject({ providerCancelAttempts: 2, providerCancelError: null });
    });

    it("a refund that arrives before its payment requests the cancel once the payment links the subscription", async () => {
      const userId = await freshUser();
      const id = uid("sub");
      await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 })));
      const pay = uid("pay");
      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
      expect((await sub(id)).providerCancelRequestedAt).toBeNull();
      await process(parse("payment.succeeded", dodoPayment({ paymentId: pay, subscriptionId: id })));
      expect((await ent(userId)).tier).toBe("free");
      expect((await sub(id)).providerCancelRequestedAt).not.toBeNull();
      const { provider } = fakeProvider();
      await cancelRevokedSubscriptions(db, provider);
    });

    // A1 (governance review): Dodo can send payment.succeeded before subscription.active, or both at once.
    it("payment before subscription: the snapshot links the payment, and a later refund cancels the subscription", async () => {
      const userId = await freshUser();
      const id = uid("sub");
      const pay = uid("pay");
      await process(parse("payment.succeeded", dodoPayment({ paymentId: pay, subscriptionId: id, userId })));
      const [early] = await db.select().from(payment).where(eq(payment.providerPaymentId, pay));
      expect(early).toMatchObject({ subscriptionId: null, providerSubscriptionId: id, userId });
      await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 })));
      const [linked] = await db.select().from(payment).where(eq(payment.providerPaymentId, pay));
      expect(linked.subscriptionId).toBe((await sub(id)).id);

      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
      expect((await ent(userId)).tier).toBe("free");
      expect(await sub(id)).toMatchObject({
        accessRevokedAt: expect.any(Date),
        providerCancelRequestedAt: expect.any(Date),
      });
      const { state, provider } = fakeProvider();
      expect(await cancelRevokedSubscriptions(db, provider)).toMatchObject({ cancelled: 1 });
      expect(state.cancels).toEqual([id]);
    });

    it("payment and refund before the subscription: the snapshot revokes it instead of granting Pro", async () => {
      const userId = await freshUser();
      const id = uid("sub");
      const pay = uid("pay");
      await process(parse("payment.succeeded", dodoPayment({ paymentId: pay, subscriptionId: id, userId })));
      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
      await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 })));
      expect((await ent(userId)).tier).toBe("free");
      expect(await sub(id)).toMatchObject({
        accessRevokedAt: expect.any(Date),
        providerCancelRequestedAt: expect.any(Date),
      });
      // A renewal snapshot later can't hand Pro back.
      await process(parse("subscription.renewed", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 60 })));
      expect((await ent(userId)).tier).toBe("free");
    });

    it("payment and subscription processed concurrently: the payment is always linked and a refund cancels", async () => {
      for (let round = 0; round < 6; round++) {
        const userId = await freshUser();
        const id = uid("sub");
        const pay = uid("pay");
        const events = [
          parse("payment.succeeded", dodoPayment({ paymentId: pay, subscriptionId: id, userId })),
          parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 })),
        ];
        if (round % 2) events.reverse();
        const handles = events.map(() => createDb({ connectionString: env.tdb.url, appEnv: "test" }));
        try {
          await Promise.all(events.map((e, i) => processBillingEvent(handles[i].db, "dodo", e)));
        } finally {
          await Promise.all(handles.map((h) => h.close()));
        }
        const [p] = await db.select().from(payment).where(eq(payment.providerPaymentId, pay));
        expect(p.subscriptionId).toBe((await sub(id)).id);
        await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
        expect(await sub(id)).toMatchObject({ providerCancelRequestedAt: expect.any(Date) });
        expect((await ent(userId)).tier).toBe("free");
      }
    });

    it("a refund of a payment with no subscription reference revokes the user's live subscription", async () => {
      const userId = await freshUser();
      const id = uid("sub");
      await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 })));
      const pay = uid("pay");
      // A payment stored before provider_subscription_id existed: no link of either kind.
      await process(parse("payment.succeeded", dodoPayment({ paymentId: pay, userId })));
      expect((await db.select().from(payment).where(eq(payment.providerPaymentId, pay)))[0]).toMatchObject({
        subscriptionId: null,
        providerSubscriptionId: null,
      });
      await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
      expect((await ent(userId)).tier).toBe("free");
      expect(await sub(id)).toMatchObject({
        accessRevokedAt: expect.any(Date),
        providerCancelRequestedAt: expect.any(Date),
      });
      const [audit] = await db
        .select()
        .from(auditLog)
        .where(and(eq(auditLog.action, "billing.access_revoked"), eq(auditLog.target, `user:${userId}`)))
        .orderBy(desc(auditLog.at))
        .limit(1);
      expect(audit.meta).toMatchObject({ via: "user_live_subscriptions", subscriptions: [(await sub(id)).id] });
    });

    it("the webhook route cancels at the provider after the refund commits", async () => {
      const userId = await freshUser();
      const { id, pay } = await subscribeAndPay(userId);
      vi.stubEnv("DODO_API_KEY", "test_key_not_real");
      vi.stubEnv("DODO_API_BASE_URL", "http://127.0.0.1:9");
      const calls: [string, string][] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string, init?: RequestInit) => {
          calls.push([init?.method ?? "GET", url]);
          return init?.method === "PATCH"
            ? Response.json({})
            : Response.json(dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 }));
        })
      );
      try {
        const body = envelope("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay }));
        const res = await call(webhookPOST, "/api/billing/webhook/dodo", {
          method: "POST",
          body,
          origin: null,
          headers: await signedHeaders(WEBHOOK_SECRET, body),
          params: { provider: "dodo" },
        });
        expect(res.status).toBe(200);
        expect(calls.filter(([m]) => m === "PATCH").map(([, u]) => u)).toEqual([
          `http://127.0.0.1:9/subscriptions/${id}`,
        ]);
        expect((await sub(id)).providerCancelledAt).not.toBeNull();
      } finally {
        vi.unstubAllGlobals();
        vi.stubEnv("DODO_API_KEY", "");
        vi.stubEnv("DODO_API_BASE_URL", "");
      }
    });

    it("a provider outage during the webhook still answers 200 and leaves the cancel for the retry", async () => {
      const userId = await freshUser();
      const { id, pay } = await subscribeAndPay(userId);
      vi.stubEnv("DODO_API_KEY", "test_key_not_real");
      vi.stubEnv("DODO_API_BASE_URL", "http://127.0.0.1:9");
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response("down", { status: 503 }))
      );
      try {
        const body = envelope("dispute.lost", dodoDispute({ disputeId: uid("dp"), paymentId: pay }));
        const res = await call(webhookPOST, "/api/billing/webhook/dodo", {
          method: "POST",
          body,
          origin: null,
          headers: await signedHeaders(WEBHOOK_SECRET, body),
          params: { provider: "dodo" },
        });
        expect(res.status).toBe(200);
        expect((await ent(userId)).tier).toBe("free");
        expect(await sub(id)).toMatchObject({ providerCancelledAt: null, providerCancelAttempts: 1 });
      } finally {
        vi.unstubAllGlobals();
        vi.stubEnv("DODO_API_KEY", "");
        vi.stubEnv("DODO_API_BASE_URL", "");
      }
    });
  });

  it("a refund that arrives before its payment keeps the refunded status", async () => {
    const pay = uid("pay");
    await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
    await process(parse("payment.succeeded", dodoPayment({ paymentId: pay })));
    expect((await db.select().from(payment).where(eq(payment.providerPaymentId, pay)))[0]).toMatchObject({
      status: "refunded",
      amountMinor: 900,
    });
  });

  it("events for unknown users change nothing; errors are stored and the event is retried", async () => {
    await process(
      parse(
        "subscription.active",
        dodoSubscription({ subscriptionId: uid("sub"), userId: "0190a3b4-0000-7000-8000-00000000dead" })
      )
    );
    // A payment the database refuses (invalid currency) fails, keeps the error, and succeeds when redelivered fixed.
    const pay = uid("pay");
    const bad = parse("payment.succeeded", dodoPayment({ paymentId: pay }));
    const broken: BillingEvent = {
      ...bad,
      kind: "payment",
      type: "succeeded",
      payment: { ...(bad as Extract<BillingEvent, { kind: "payment" }>).payment, currency: "US" },
    };
    await expect(process(broken)).rejects.toThrow();
    const [row] = await db.select().from(webhookEvent).where(eq(webhookEvent.eventId, bad.id));
    expect(row.processedAt).toBeNull();
    expect(row.error).toBeTruthy();
    expect(await process(bad)).toBe("processed");
    const [after] = await db.select().from(webhookEvent).where(eq(webhookEvent.eventId, bad.id));
    expect(after).toMatchObject({ error: null });
  });

  describe("webhook route", () => {
    const post = async (body: string, headers: Record<string, string>) =>
      call(webhookPOST, "/api/billing/webhook/dodo", {
        method: "POST",
        body,
        origin: null,
        headers,
        params: { provider: "dodo" },
      });

    it("valid → 200 and state change; replay → processed once", async () => {
      const userId = await freshUser();
      const id = uid("sub");
      const body = envelope("subscription.active", dodoSubscription({ subscriptionId: id, userId }));
      const headers = await signedHeaders(WEBHOOK_SECRET, body);
      const res = await post(body, headers);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ received: true, status: "processed" });
      expect((await sub(id)).status).toBe("active");
      expect(await (await post(body, headers)).json()).toEqual({ received: true, status: "duplicate" });
    });

    it("bad signature or stale timestamp → 401 and nothing stored", async () => {
      const id = uid("sub");
      const body = envelope("subscription.active", dodoSubscription({ subscriptionId: id, userId: env.ids.free }));
      const forged = await signedHeaders(testWebhookSecret(), body, { id: "msg_forged" });
      expect((await post(body, forged)).status).toBe(401);
      const stale = await signedHeaders(WEBHOOK_SECRET, body, {
        id: "msg_stale",
        timestamp: Math.floor(Date.now() / 1000) - 600,
      });
      expect((await post(body, stale)).status).toBe(401);
      expect(await sub(id)).toBeUndefined();
      expect(await db.select().from(webhookEvent).where(eq(webhookEvent.eventId, "msg_forged"))).toHaveLength(0);
    });

    it("unknown provider → 404", async () => {
      const res = await call(webhookPOST, "/api/billing/webhook/paddle", {
        method: "POST",
        body: "{}",
        origin: null,
        params: { provider: "paddle" },
      });
      expect(res.status).toBe(404);
    });
  });

  describe("entitlement refresh route", () => {
    const keyring = () => keyringFromEnv(ENT_SECRET, undefined);
    const tokenOf = (res: Response) =>
      res.headers
        .getSetCookie()
        .find((c) => c.startsWith("tts_ent="))!
        .split(";")[0]
        .slice("tts_ent=".length);

    it("issues tier=pro to a Pro user, and drops to free once access is revoked", async () => {
      const cookie = await testLoginAs("pro_monthly");
      const res = await call(refreshPOST, "/api/entitlements/refresh", { method: "POST", cookie });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ tier: "pro", hold: false, stale: false });
      const claims = await verifyEntitlement(tokenOf(res), keyring());
      expect(claims).toMatchObject({ sub: env.ids.pro_monthly, tier: "pro", role: "user" });
      expect(res.headers.getSetCookie().find((c) => c.startsWith("tts_ent="))).toMatch(/HttpOnly/);

      // Revoke (as a lost dispute would): version bump + free.
      await db
        .update(entitlement)
        .set({ tier: "free", version: claims!.v + 1 })
        .where(eq(entitlement.userId, env.ids.pro_monthly));
      const again = await call(refreshPOST, "/api/entitlements/refresh", {
        method: "POST",
        cookie: cookieHeader(res, cookie),
      });
      expect(await again.json()).toMatchObject({ tier: "free", stale: true, v: claims!.v + 1 });
    });

    it("refuses a cookie copied from another user, and a newer version than the database", async () => {
      const pro = await testLoginAs("pro_yearly");
      const proRes = await call(refreshPOST, "/api/entitlements/refresh", { method: "POST", cookie: pro });
      const stolen = `tts_ent=${tokenOf(proRes)}`;
      const free = await testLoginAs("free");
      const res = await call(refreshPOST, "/api/entitlements/refresh", {
        method: "POST",
        cookie: `${free}; ${stolen}`,
      });
      expect(res.status).toBe(409);
      expect(((await res.json()) as { error: { code: string } }).error.code).toBe("user_mismatch");
      expect(res.headers.getSetCookie().some((c) => c.startsWith("tts_ent=;") && /Max-Age=0/.test(c))).toBe(true);

      await db.update(entitlement).set({ version: 0 }).where(eq(entitlement.userId, env.ids.pro_yearly));
      const rollback = await call(refreshPOST, "/api/entitlements/refresh", {
        method: "POST",
        cookie: cookieHeader(proRes, pro),
      });
      expect(((await rollback.json()) as { error: { code: string } }).error.code).toBe("version_rollback");
    });

    it("flags the on-hold grace period, and answers 401 with cleared cookies when signed out", async () => {
      const held = await testLoginAs("on_hold");
      expect(
        await (await call(refreshPOST, "/api/entitlements/refresh", { method: "POST", cookie: held })).json()
      ).toMatchObject({ tier: "pro", hold: true });
      const anon = await call(refreshPOST, "/api/entitlements/refresh", { method: "POST" });
      expect(anon.status).toBe(401);
      expect(anon.headers.getSetCookie()).toHaveLength(2);
      const expired = await testLoginAs("pro_expired");
      expect(
        await (await call(refreshPOST, "/api/entitlements/refresh", { method: "POST", cookie: expired })).json()
      ).toMatchObject({ tier: "free" });
    });
  });

  describe("checkout route", () => {
    // APP_ENV=test: no prices announced, so the automatic-renewal box is the price-free text.
    const versionsFor = (plan: "pro_monthly" | "pro_yearly", price: string | null = null) =>
      Object.fromEntries(checkoutConsents(plan, price).map((c) => [c.key, c.version]));
    const consents = versionsFor("pro_monthly");

    it("logs the consents and returns the provider's checkout URL (stubbed provider)", async () => {
      vi.stubEnv("DODO_API_KEY", "test_key_not_real");
      vi.stubEnv("DODO_API_BASE_URL", "http://127.0.0.1:9");
      const fetchStub = vi.fn(async () =>
        Response.json({ session_id: "cks_1", checkout_url: "https://test.checkout.example/cks_1" })
      );
      vi.stubGlobal("fetch", fetchStub);
      await freshUser();
      const cookie = await testLoginAs("free");
      const res = await call(checkoutPOST, "/api/billing/checkout", {
        method: "POST",
        cookie,
        body: { plan: "pro_yearly", consents: versionsFor("pro_yearly") },
        headers: { "cf-ipcountry": "DE" },
      });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ url: "https://test.checkout.example/cks_1" });
      const sent = JSON.parse(String((fetchStub.mock.calls[0] as unknown as [string, RequestInit])[1].body));
      expect(sent.metadata.user_id).toBe(env.ids.free);
      expect(sent.billing_address).toEqual({ country: "DE" });
      const logged = await db.select().from(consentLog).where(eq(consentLog.userId, env.ids.free));
      expect(logged.map((c) => c.textVersion)).toEqual(
        expect.arrayContaining(Object.values(versionsFor("pro_yearly")))
      );
      expect(logged.find((c) => c.kind === "eu_withdrawal_waiver")?.country).toBe("DE");
      // T-044 / T-049: the automatic-renewal box (its own kind) and the adult box (age_confirmation, own version).
      expect(logged.find((c) => c.kind === "auto_renewal")?.textVersion).toBe(
        "auto-renewal-2026-12/pro_yearly/unpriced"
      );
      expect(logged.filter((c) => c.kind === "age_confirmation").map((c) => c.textVersion)).toContain(
        "checkout-adult-2026-12"
      );
    });

    it("re-checks the automatic-renewal box against the price estimate for the visitor's region", async () => {
      vi.stubEnv("DODO_API_KEY", "test_key_not_real");
      vi.stubEnv("DODO_API_BASE_URL", "http://127.0.0.1:9");
      vi.stubEnv("APP_ENV", "preview"); // sample prices ($9 / $90 base), as the pricing page shows them
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => Response.json({ session_id: "cks_2", checkout_url: "https://test.checkout.example/cks_2" }))
      );
      try {
        // Its own user: the checkout limit (5/min per user) is shared with the tests around it.
        const cookie = await testLoginAs("admin");
        const india = checkoutSummary("pro_yearly", { regionCookie: "IN", country: "US" }, { appEnv: "preview" });
        const us = checkoutSummary("pro_yearly", { country: "US" }, { appEnv: "preview" });
        expect(us.price).toBe("$90");
        expect(india.tier).toBe("C");
        expect(india.price).not.toBe(us.price);
        const post = (versions: Record<string, string>) =>
          call(checkoutPOST, "/api/billing/checkout", {
            method: "POST",
            cookie: `${cookie}; tts_region=IN`,
            body: { plan: "pro_yearly", consents: versions },
            headers: { "cf-ipcountry": "US" },
          });
        // The page showed the tier-A price, but this request comes with the India region cookie: refused.
        expect((await post(versionsFor("pro_yearly", us.price))).status).toBe(409);
        expect((await post(versionsFor("pro_yearly", india.price))).status).toBe(200);
        const [row] = await db
          .select()
          .from(consentLog)
          .where(and(eq(consentLog.userId, env.ids.admin), eq(consentLog.kind, "auto_renewal")))
          .orderBy(desc(consentLog.at))
          .limit(1);
        expect(row.textVersion).toBe(`auto-renewal-2026-12/pro_yearly/usd-${india.price!.slice(1)}`);
      } finally {
        vi.stubEnv("APP_ENV", "test");
      }
    });

    it("refuses outdated consent texts, missing consents, existing subscribers and signed-out users", async () => {
      const cookie = await testLoginAs("free");
      const outdated = await call(checkoutPOST, "/api/billing/checkout", {
        method: "POST",
        cookie,
        body: { plan: "pro_monthly", consents: { ...consents, moneyBackGuarantee: "old" } },
      });
      expect(outdated.status).toBe(409);
      const missing = await call(checkoutPOST, "/api/billing/checkout", {
        method: "POST",
        cookie,
        body: { plan: "pro_monthly", consents: { terms: consents.terms } },
      });
      expect(missing.status).toBe(400);
      const pro = await testLoginAs("pro_monthly");
      const already = await call(checkoutPOST, "/api/billing/checkout", {
        method: "POST",
        cookie: pro,
        body: { plan: "pro_monthly", consents },
      });
      expect(((await already.json()) as { error: { code: string } }).error.code).toBe("already_subscribed");
      expect(
        (await call(checkoutPOST, "/api/billing/checkout", { method: "POST", body: { plan: "pro_monthly", consents } }))
          .status
      ).toBe(401);
    });

    it("is unavailable without a provider key, and absent while the paywall is off", async () => {
      vi.stubEnv("DODO_API_KEY", "");
      const cookie = await testLoginAs("free");
      const res = await call(checkoutPOST, "/api/billing/checkout", {
        method: "POST",
        cookie,
        body: { plan: "pro_monthly", consents },
      });
      expect(res.status).toBe(503);
      vi.stubEnv("PAYWALL", "off");
      expect(
        (
          await call(checkoutPOST, "/api/billing/checkout", {
            method: "POST",
            cookie,
            body: { plan: "pro_monthly", consents },
          })
        ).status
      ).toBe(404);
      vi.stubEnv("PAYWALL", "on");
    });
  });

  it("reconciliation fixes drift from the provider and audits it", async () => {
    const userId = await freshUser();
    const id = uid("sub");
    await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 })));
    const ghost = uid("sub");
    await process(
      parse(
        "subscription.active",
        dodoSubscription({ subscriptionId: ghost, userId: env.ids.admin, periodEndDays: 30 })
      )
    );
    const truth = parseDodoEvent(
      envelope("subscription.renewed", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 45 })),
      "x",
      TEST_PRODUCTS
    );
    const ghostTruth = parseDodoEvent(
      envelope(
        "subscription.expired",
        dodoSubscription({ subscriptionId: ghost, userId: env.ids.admin, status: "expired" })
      ),
      "y",
      TEST_PRODUCTS
    );
    const provider = {
      id: "dodo",
      listActiveSubscriptions: async () => ({
        items: [(truth as Extract<BillingEvent, { kind: "subscription" }>).subscription],
      }),
      getSubscription: async () => (ghostTruth as Extract<BillingEvent, { kind: "subscription" }>).subscription,
    } as unknown as PaymentProvider;
    const report = await reconcile(db, provider);
    expect(report.corrected.map((c) => c.providerSubscriptionId).sort()).toEqual([id, ghost].sort());
    expect((await sub(id)).currentPeriodEnd!.getTime()).toBeGreaterThan(Date.now() + 44 * DAY);
    expect((await sub(ghost)).status).toBe("expired");
    // A second run finds nothing to fix.
    const again = await reconcile(db, {
      ...provider,
      listActiveSubscriptions: async () => ({
        items: [(truth as Extract<BillingEvent, { kind: "subscription" }>).subscription],
      }),
    } as PaymentProvider);
    expect(again.corrected).toEqual([]);
  });

  it("sends the yearly renewal reminder 7 days ahead, once per renewal", async () => {
    const userId = await freshUser();
    await process(
      parse(
        "subscription.active",
        dodoSubscription({
          subscriptionId: uid("sub"),
          userId,
          plan: "pro_yearly",
          periodEndDays: 7.5,
          currency: "EUR",
          amount: 9000,
        })
      )
    );
    const sent: { to: string; subject: string; text: string }[] = [];
    const sender = { send: async (m: { to: string; subject: string; text: string }) => (sent.push(m), { id: "x" }) };
    expect(await sendRenewalReminders(db, sender, { siteUrl: "https://example.test" })).toEqual({ sent: 1 });
    expect(sent[0].to).toBe("free@users.tokenstoscale.test");
    expect(sent[0].text).toMatch(/€90\.00/);
    expect(sent[0].text).toMatch(/example\.test\/account\/billing/);
    expect(await sendRenewalReminders(db, sender, { siteUrl: "https://example.test" })).toEqual({ sent: 0 });
  });

  it("a skipped daily run doesn't lose the reminder: the next run sends it, once (B2)", async () => {
    const userId = await freshUser();
    const now = new Date();
    // The run 7.5 days ahead of this renewal never happened (failed or skipped): it is now 6.5 days away.
    await process(
      parse(
        "subscription.active",
        dodoSubscription({ subscriptionId: uid("sub"), userId, plan: "pro_yearly", periodEndDays: 6.5, now })
      )
    );
    // A renewal further out than 8 days is not due yet.
    const later = uid("sub");
    const sent: { to: string }[] = [];
    const sender = { send: async (m: { to: string }) => (sent.push(m), { id: "x" }) };
    expect(await sendRenewalReminders(db, sender, { siteUrl: "https://example.test", now })).toEqual({ sent: 1 });
    expect(await sendRenewalReminders(db, sender, { siteUrl: "https://example.test", now })).toEqual({ sent: 0 });
    // Next day, one day closer: still nothing more.
    const tomorrow = new Date(now.getTime() + DAY);
    expect(await sendRenewalReminders(db, sender, { siteUrl: "https://example.test", now: tomorrow })).toEqual({
      sent: 0,
    });
    expect(sent).toHaveLength(1);

    const other = await freshUser();
    await process(
      parse(
        "subscription.active",
        dodoSubscription({ subscriptionId: later, userId: other, plan: "pro_yearly", periodEndDays: 8.5, now })
      )
    );
    expect(await sendRenewalReminders(db, sender, { siteUrl: "https://example.test", now })).toEqual({ sent: 0 });
    // A renewal already past is never reminded.
    await db
      .update(subscription)
      .set({ currentPeriodEnd: new Date(now.getTime() - DAY) })
      .where(eq(subscription.providerSubscriptionId, later));
    expect(await sendRenewalReminders(db, sender, { siteUrl: "https://example.test", now })).toEqual({ sent: 0 });
  });

  it("queues the newsletter list sync when the effective tier changes, so the Pro segment follows (B9)", async () => {
    const userId = await freshUser();
    const [linked] = await db
      .insert(newsletterSubscriber)
      .values({ email: `pro-segment-${uid("n")}@users.tokenstoscale.test`, status: "active", userId })
      .returning({ id: newsletterSubscriber.id });
    const queued = async () => {
      const rows = await db.select().from(newsletterSync).where(eq(newsletterSync.subscriberId, linked.id));
      await db.delete(newsletterSync).where(eq(newsletterSync.subscriberId, linked.id));
      return rows.length;
    };
    await queued();
    const id = uid("sub");
    await process(parse("subscription.active", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 30 })));
    expect(await queued()).toBe(1);
    // A renewal keeps Pro: nothing to push.
    await process(parse("subscription.renewed", dodoSubscription({ subscriptionId: id, userId, periodEndDays: 60 })));
    expect(await queued()).toBe(0);
    // Losing Pro (a refund of the only payment) queues it again.
    const pay = uid("pay");
    await process(parse("payment.succeeded", dodoPayment({ paymentId: pay, subscriptionId: id })));
    await process(parse("refund.succeeded", dodoRefund({ refundId: uid("re"), paymentId: pay })));
    expect((await ent(userId)).tier).toBe("free");
    expect(await queued()).toBe(1);
    await db.delete(newsletterSubscriber).where(eq(newsletterSubscriber.id, linked.id));
  });
});
