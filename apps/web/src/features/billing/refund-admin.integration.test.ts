import { and, eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as closePOST } from "@/app/api/admin/refund-requests/route";
import { call, setupAuthTestEnv, testLoginAs } from "@/features/auth/test-helpers";
import type { Db } from "@/server/db/client";
import { auditLog, payment, refundRequest, session, subscription } from "@/server/db/schema";
import { testDatabaseAvailable } from "@/server/db/testing";
import { setRateLimiter } from "@/server/http";
import { MemoryRateLimiter } from "@/server/rate-limit";
import { closeRefundRequest, listRefundRequests, refundRequestDetail } from "./refund-admin";

// Governance hardening A3: closing refund requests from /admin/refunds. Access control of the route (admins only,
// fresh sign-in, strict body, rate limit), the state change and its audit row, and that closing changes nothing
// else: no refund, no cancellation, no payment or subscription change.
const available = await testDatabaseAvailable();

type Body = { error?: { code: string }; status?: string; id?: string };
const DAY = 86_400_000;

describe.skipIf(!available)("refund requests, admin side (integration)", () => {
  let env: Awaited<ReturnType<typeof setupAuthTestEnv>>;
  let db: Db;
  let subId: string;

  beforeAll(async () => {
    env = await setupAuthTestEnv();
    db = env.tdb.db;
    const [sub] = await db
      .select({ id: subscription.id })
      .from(subscription)
      .where(eq(subscription.userId, env.ids.pro_monthly))
      .limit(1);
    subId = sub!.id;
  });
  afterAll(async () => {
    await env?.teardown();
  });
  beforeEach(() => setRateLimiter(new MemoryRateLimiter()));
  afterEach(() => setRateLimiter(null));

  const newRequest = async (over: Partial<typeof refundRequest.$inferInsert> = {}) => {
    const [row] = await db
      .insert(refundRequest)
      .values({ userId: env.ids.pro_monthly, kind: "guarantee", guaranteeEligible: true, ...over })
      .returning({ id: refundRequest.id });
    return row!.id;
  };
  const closeOpen = () =>
    db
      .update(refundRequest)
      .set({ status: "closed", closedAt: new Date() })
      .where(and(eq(refundRequest.subscriptionId, subId), eq(refundRequest.status, "open")));
  const post = (cookie: string | undefined, body: unknown) =>
    call(closePOST, "/api/admin/refund-requests", { method: "POST", cookie, body });
  const ageSessions = (userId: string, minutes: number) =>
    db
      .update(session)
      .set({ createdAt: sql`now() - make_interval(mins => ${minutes})` })
      .where(eq(session.userId, userId));

  it("refuses anyone but a freshly signed-in admin, and changes nothing", async () => {
    await closeOpen();
    const id = await newRequest({ subscriptionId: subId });
    expect((await post(undefined, { id, status: "refunded" })).status).toBe(401);
    const user = await testLoginAs("pro_monthly");
    const forbidden = await post(user, { id, status: "refunded" });
    expect(forbidden.status).toBe(403);
    expect(((await forbidden.json()) as Body).error?.code).toBe("forbidden");

    const admin = await testLoginAs("admin");
    await ageSessions(env.ids.admin, 11);
    const stale = await post(admin, { id, status: "refunded" });
    expect(stale.status).toBe(403);
    expect(((await stale.json()) as Body).error?.code).toBe("reauth_required");
    const reauth = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "admin.reauth_required"), eq(auditLog.target, `refund_request:${id}`)));
    expect(reauth).toHaveLength(1);

    const [row] = await db.select().from(refundRequest).where(eq(refundRequest.id, id));
    expect(row).toMatchObject({ status: "open", closedAt: null });
  });

  it("validates the body strictly", async () => {
    const admin = await testLoginAs("admin");
    const id = await newRequest();
    for (const body of [
      { id: "not-a-uuid", status: "refunded" },
      { id, status: "open" },
      { id, status: "refunded", amount: 900 },
      { id },
    ]) {
      expect((await post(admin, body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  it("closes an open request, audits it, and refunds or cancels nothing", async () => {
    await closeOpen();
    const id = await newRequest({ subscriptionId: subId, note: "please refund" });
    const before = {
      sub: await db.select().from(subscription).where(eq(subscription.id, subId)),
      payments: await db.select().from(payment).where(eq(payment.userId, env.ids.pro_monthly)),
    };
    const admin = await testLoginAs("admin");
    const res = await post(admin, { id, status: "refunded" });
    expect(res.status).toBe(200);
    expect((await res.json()) as Body).toMatchObject({ id, status: "refunded" });

    const [row] = await db.select().from(refundRequest).where(eq(refundRequest.id, id));
    expect(row!.status).toBe("refunded");
    expect(row!.closedAt).toBeInstanceOf(Date);
    expect(row!.note).toBe("please refund");
    const audit = await db
      .select()
      .from(auditLog)
      .where(and(eq(auditLog.action, "admin.refund_request_closed"), eq(auditLog.target, `refund_request:${id}`)));
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor: env.ids.admin, meta: { status: "refunded", kind: "guarantee" } });

    expect(await db.select().from(subscription).where(eq(subscription.id, subId))).toEqual(before.sub);
    expect(await db.select().from(payment).where(eq(payment.userId, env.ids.pro_monthly))).toEqual(before.payments);

    // Closed once: a second decision is refused and changes nothing.
    const again = await post(admin, { id, status: "declined" });
    expect(again.status).toBe(409);
    expect(((await again.json()) as Body).error?.code).toBe("already_closed");
    const [still] = await db.select().from(refundRequest).where(eq(refundRequest.id, id));
    expect(still!.status).toBe("refunded");
  });

  it("404 for an unknown request", async () => {
    const admin = await testLoginAs("admin");
    const res = await post(admin, { id: "01900000-0000-7000-8000-000000000000", status: "declined" });
    expect(res.status).toBe(404);
    await expect(
      closeRefundRequest(db, { id: "01900000-0000-7000-8000-000000000000", status: "closed", actor: "x" })
    ).rejects.toMatchObject({ status: 404 });
  });

  it("is rate-limited per admin", async () => {
    const admin = await testLoginAs("admin");
    const unknown = { id: "01900000-0000-7000-8000-000000000001", status: "closed" };
    for (let i = 0; i < 5; i++) expect((await post(admin, unknown)).status).toBe(404);
    expect((await post(admin, unknown)).status).toBe(429);
  });

  it("lists open requests first and recent closed ones, without the note; the detail has the note", async () => {
    const now = new Date();
    const open = await newRequest({ kind: "withdrawal", note: "secret note text", guaranteeEligible: false });
    const recent = await newRequest({ status: "declined", closedAt: new Date(now.getTime() - 10 * DAY) });
    const old = await newRequest({ status: "declined", closedAt: new Date(now.getTime() - 120 * DAY) });
    const rows = await listRefundRequests(db, now);
    const ids = rows.map((r) => r.id);
    expect(ids).toContain(open);
    expect(ids).toContain(recent);
    expect(ids).not.toContain(old);
    const firstClosed = rows.findIndex((r) => r.status !== "open");
    expect(rows.slice(0, firstClosed === -1 ? rows.length : firstClosed).every((r) => r.status === "open")).toBe(true);
    expect(rows.slice(firstClosed).every((r) => r.status !== "open")).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("secret note text");
    expect(rows.find((r) => r.id === open)).toMatchObject({
      kind: "withdrawal",
      hasNote: true,
      guaranteeEligible: false,
    });

    expect(await refundRequestDetail(db, open)).toMatchObject({ note: "secret note text", status: "open" });
    expect(await refundRequestDetail(db, "nope")).toBeNull();
  });
});
