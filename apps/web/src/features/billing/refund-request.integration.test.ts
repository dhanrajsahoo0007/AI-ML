import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { POST as refundPOST } from "@/app/api/billing/refund-request/route";
import { deleteAccount } from "@/features/account";
import { call, setupAuthTestEnv, testLoginAs } from "@/features/auth/test-helpers";
import type { Db } from "@/server/db/client";
import { refundRequest, subscription } from "@/server/db/schema";
import { testDatabaseAvailable } from "@/server/db/testing";
import { testUserEmail } from "@/server/db/test-users";
import { TEST_PRODUCTS, dodoPayment, dodoSubscription, envelope } from "../../../tests/fixtures/billing/dodo";
import { business } from "@/config/business";
import { processBillingEvent } from "./apply";
import { parseDodoEvent } from "./providers/dodo";
import { REFUND_NOTIFY_MAX_ATTEMPTS, notifyRetryAfterMs, retryRefundRequestNotifications } from "./refund-notify";
import { createRefundRequest, notifyRefundRequest } from "./refund-request";

// T-044: "Request a refund or withdraw from the contract" against Postgres: the route's auth and validation, one
// open request per subscription, the guarantee snapshot, the two emails (dev outbox), and account deletion keeping
// the row without the user or the note.
const available = await testDatabaseAvailable();

type Body = { error?: { code: string }; notified?: boolean; guaranteeEligible?: boolean; id?: string };

describe.skipIf(!available)("refund requests (integration)", () => {
  let env: Awaited<ReturnType<typeof setupAuthTestEnv>>;
  let db: Db;
  let outbox: string;
  let n = 0;

  beforeAll(async () => {
    outbox = await fs.mkdtemp(path.join(os.tmpdir(), "tts-refund-mail-"));
    env = await setupAuthTestEnv({ ...TEST_PRODUCTS, DEV_MAIL_DIR: outbox });
    db = env.tdb.db;
  });
  afterAll(async () => {
    await env?.teardown();
    await fs.rm(outbox, { recursive: true, force: true });
  });

  /** A live subscription with a first payment made just now (inside the 7-day guarantee). */
  const subscribe = async (userId: string) => {
    const id = `sub_rr_${Date.now()}_${n++}`;
    const at = new Date();
    const parse = (type: string, data: unknown) =>
      parseDodoEvent(envelope(type, data, at), `msg_${id}_${type}`, TEST_PRODUCTS);
    await processBillingEvent(
      db,
      "dodo",
      parse("subscription.active", dodoSubscription({ subscriptionId: id, userId }))
    );
    await processBillingEvent(
      db,
      "dodo",
      parse("payment.succeeded", dodoPayment({ paymentId: `pay_${id}`, subscriptionId: id }))
    );
    return id;
  };
  const post = (cookie: string | undefined, body: unknown) =>
    call(refundPOST, "/api/billing/refund-request", { method: "POST", cookie, body });

  it("needs a signed-in user with a subscription, and a valid body", async () => {
    expect((await post(undefined, { kind: "guarantee" })).status).toBe(401);
    const cookie = await testLoginAs("admin");
    const none = await post(cookie, { kind: "guarantee" });
    expect(none.status).toBe(404);
    expect(((await none.json()) as Body).error?.code).toBe("no_subscription");
    expect((await post(cookie, { kind: "refund-now" })).status).toBe(400);
    expect((await post(cookie, { kind: "other", note: "x".repeat(501) })).status).toBe(400);
    expect((await post(cookie, { kind: "other", refund: true })).status).toBe(400);
  });

  it("records the request, emails billing and the buyer, and allows one open request per subscription", async () => {
    await subscribe(env.ids.free);
    const cookie = await testLoginAs("free");
    const res = await post(cookie, { kind: "withdrawal", note: "  Not for me, sorry.  " });
    expect(res.status).toBe(200);
    const body = (await res.json()) as Body;
    expect(body).toMatchObject({ notified: true, guaranteeEligible: true });

    const [row] = await db.select().from(refundRequest).where(eq(refundRequest.id, body.id!));
    expect(row).toMatchObject({
      userId: env.ids.free,
      kind: "withdrawal",
      note: "Not for me, sorry.",
      status: "open",
      guaranteeEligible: true,
      closedAt: null,
    });
    expect(row.notifiedAt).toBeInstanceOf(Date);
    // Nothing was refunded or cancelled: the subscription is still live.
    const [sub] = await db.select().from(subscription).where(eq(subscription.id, row.subscriptionId!));
    expect(sub.status).toBe("active");

    const files = await fs.readdir(outbox);
    const notice = files.find((f) => f.includes("refund-request-notice"));
    const receipt = files.find((f) => f.includes("refund-request-receipt"));
    expect(notice).toContain(business.BILLING_EMAIL.toLowerCase().replace(/[^a-z0-9]+/g, "_"));
    expect(receipt).toContain(testUserEmail("free").replace(/[^a-z0-9]+/g, "_"));
    const noticeText = await fs.readFile(path.join(outbox, notice!), "utf8");
    expect(noticeText).toContain(`Reply-To: ${testUserEmail("free")}`);
    expect(noticeText).toContain("Withdrawal from the contract");
    expect(noticeText).toContain("Not for me, sorry.");

    const again = await post(cookie, { kind: "other" });
    expect(again.status).toBe(409);
    expect(((await again.json()) as Body).error?.code).toBe("request_open");

    // Once the owner closes it, a new request can be sent.
    await db
      .update(refundRequest)
      .set({ status: "declined", closedAt: new Date() })
      .where(eq(refundRequest.id, body.id!));
    expect((await post(cookie, { kind: "other" })).status).toBe(200);
  });

  it("the database refuses a second open request for a subscription (race backstop) and a long note", async () => {
    const [sub] = await db.select().from(subscription).where(eq(subscription.userId, env.ids.free)).limit(1);
    await expect(
      db.insert(refundRequest).values({ subscriptionId: sub.id, kind: "other", guaranteeEligible: false })
    ).rejects.toThrow();
    await expect(
      db.insert(refundRequest).values({ kind: "other", guaranteeEligible: false, note: "x".repeat(501) })
    ).rejects.toThrow();
    await expect(
      db.insert(refundRequest).values({ kind: "other", guaranteeEligible: false, status: "refunded" })
    ).rejects.toThrow();
  });

  it("keeps the request when the email fails, leaving notified_at empty", async () => {
    await subscribe(env.ids.pro_expired);
    const created = await createRefundRequest(db, { userId: env.ids.pro_expired, kind: "guarantee" });
    const failing = { send: vi.fn(async () => Promise.reject(new Error("smtp down"))) };
    await expect(notifyRefundRequest(db, created, { sender: failing })).rejects.toThrow("smtp down");
    const [row] = await db.select().from(refundRequest).where(eq(refundRequest.id, created.id));
    expect(row.notifiedAt).toBeNull();
    expect(row.status).toBe("open");

    // B4: the hourly job retries it with a backoff, bounded.
    const t0 = row.createdAt.getTime();
    const at = (ms: number) => new Date(t0 + ms);
    const working = { send: vi.fn(async () => ({ id: "em_retry" })) };
    expect(await retryRefundRequestNotifications(db, { sender: working }, { now: at(60_000) })).toMatchObject({
      notified: 0,
      failed: 0,
    });
    expect(working.send).not.toHaveBeenCalled();
    // First retry after 15 minutes: still failing, the attempt is counted.
    const firstRetry = at(notifyRetryAfterMs(0) + 1000);
    expect(await retryRefundRequestNotifications(db, { sender: failing }, { now: firstRetry })).toMatchObject({
      failed: 1,
    });
    const [after1] = await db.select().from(refundRequest).where(eq(refundRequest.id, created.id));
    expect(after1).toMatchObject({ notifiedAt: null, notifyAttempts: 1 });
    // Too early for the second retry.
    expect(
      await retryRefundRequestNotifications(db, { sender: working }, { now: new Date(firstRetry.getTime() + 60_000) })
    ).toMatchObject({ notified: 0 });
    // After the backoff the email goes out (both messages), once.
    const secondRetry = new Date(firstRetry.getTime() + notifyRetryAfterMs(1) + 1000);
    expect(await retryRefundRequestNotifications(db, { sender: working }, { now: secondRetry })).toMatchObject({
      notified: 1,
    });
    expect(working.send).toHaveBeenCalledTimes(2);
    const [done] = await db.select().from(refundRequest).where(eq(refundRequest.id, created.id));
    expect(done.notifiedAt).toBeInstanceOf(Date);
    expect(done.notifyAttempts).toBe(2);
    expect(
      await retryRefundRequestNotifications(
        db,
        { sender: working },
        { now: new Date(secondRetry.getTime() + 86_400_000) }
      )
    ).toMatchObject({ notified: 0 });
    expect(working.send).toHaveBeenCalledTimes(2);
  });

  it("stops retrying a notification after the last attempt and reports it (B4)", async () => {
    const created = await createRefundRequest(db, { userId: env.ids.pro_expired, kind: "other" }).catch(async () => {
      // The earlier test left an open request on this subscription: reuse it.
      const [open] = await db.select().from(refundRequest).where(eq(refundRequest.userId, env.ids.pro_expired));
      return open;
    });
    await db
      .update(refundRequest)
      .set({ notifiedAt: null, notifyAttempts: REFUND_NOTIFY_MAX_ATTEMPTS, notifyAttemptedAt: new Date(0) })
      .where(eq(refundRequest.id, created.id));
    const sender = { send: vi.fn(async () => ({ id: "em_never" })) };
    const report = await retryRefundRequestNotifications(
      db,
      { sender },
      { now: new Date(Date.now() + 365 * 86_400_000) }
    );
    expect(report.givenUp).toBeGreaterThanOrEqual(1);
    expect(sender.send).not.toHaveBeenCalled();
  });

  it("account deletion keeps the request without the user reference or the note, and closes it", async () => {
    const userId = env.ids.on_hold;
    const subId = await subscribe(userId);
    const created = await createRefundRequest(db, { userId, kind: "other", note: "my phone is 555-0100" });
    await db.update(subscription).set({ status: "cancelled" }).where(eq(subscription.providerSubscriptionId, subId));
    await deleteAccount(db, userId, { hashSecret: "vitest-privacy-hash-secret-0123456789abcdef" });
    const [row] = await db.select().from(refundRequest).where(eq(refundRequest.id, created.id));
    // Closed at deletion (governance review A2), so the 3-year retention after closing applies to it.
    expect(row).toMatchObject({
      userId: null,
      note: null,
      kind: "other",
      status: "closed",
      closedAt: expect.any(Date),
    });
  });
});
