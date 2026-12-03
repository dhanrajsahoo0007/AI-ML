import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import * as t from "@/server/db/schema";
import { testDatabaseAvailable } from "@/server/db/testing";
import { call, cookieHeader, setupAuthTestEnv, testLoginAs } from "@/features/auth/test-helpers";
import { PostgresNewsletterStore } from "@/features/newsletter/store-postgres";
import { emailHash } from "@/server/db/email-hash";
import { deleteAccount, exportUserData, setSubscriptionCanceller } from "./data";

// Export and delete (plan §8.3, §11.2): only your own rows, re-auth within 10 minutes, cascading delete.
const available = await testDatabaseAvailable();

describe.skipIf(!available)("account data (integration)", () => {
  let env: Awaited<ReturnType<typeof setupAuthTestEnv>>;
  beforeAll(async () => {
    env = await setupAuthTestEnv();
  });
  afterAll(async () => {
    await env?.teardown();
  });
  afterEach(() => setSubscriptionCanceller(null));

  const routes = async () => ({
    exportRoute: (await import("@/app/api/account/export/route")).GET,
    deleteRoute: (await import("@/app/api/account/delete/route")).POST,
    sessionsRoute: (await import("@/app/api/account/sessions/route")).DELETE,
    progressRoute: (await import("@/app/api/progress/route")).POST,
  });

  /** Ages every session of the user so it is no longer "fresh". */
  const ageSessions = (userId: string, minutes: number) =>
    env.tdb.db
      .update(t.session)
      .set({ createdAt: sql`now() - make_interval(mins => ${minutes})` })
      .where(eq(t.session.userId, userId));

  it("exports the user's own rows and nothing of anyone else's", async () => {
    const { exportRoute, progressRoute } = await routes();
    const mine = await testLoginAs("pro_monthly");
    const theirs = await testLoginAs("pro_yearly");
    await call(progressRoute, "/api/progress", {
      method: "POST",
      body: { contentKey: "system-design/caching/cdn", kind: "complete" },
      cookie: mine,
    });
    await call(progressRoute, "/api/progress", {
      method: "POST",
      body: { contentKey: "cloud/aws/secret-other-user", kind: "bookmark" },
      cookie: theirs,
    });

    // A refund request of each user (T-044): only the user's own is exported.
    await env.tdb.db.insert(t.refundRequest).values([
      { userId: env.ids.pro_monthly, kind: "guarantee", guaranteeEligible: true, note: "my own note" },
      { userId: env.ids.pro_yearly, kind: "other", guaranteeEligible: false, note: "secret-other-user note" },
    ]);

    const res = await call(exportRoute, "/api/account/export", { cookie: mine });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(/^attachment; filename="tokenstoscale-export-/);
    const text = await res.text();
    const data = JSON.parse(text);
    expect(data.profile.email).toBe("pro-monthly@users.tokenstoscale.test");
    expect(data.progress.map((p: { contentKey: string }) => p.contentKey)).toEqual(["system-design/caching/cdn"]);
    expect(data.billing.subscriptions).toHaveLength(1);
    expect(data.billing.refundRequests).toMatchObject([{ kind: "guarantee", note: "my own note", status: "open" }]);
    expect(data.consents[0].kind).toBe("age_confirmation");
    // Nothing that identifies another user, and no secrets.
    for (const key of ["free", "pro_yearly", "pro_expired", "on_hold", "admin"] as const) {
      expect(text).not.toContain(env.ids[key]);
    }
    expect(text).not.toContain("pro-yearly@");
    expect(text).not.toContain("secret-other-user");
    expect(text).not.toMatch(/"token"|accessToken|refreshToken|idToken/);
  });

  it("requires a sign-in within the last 10 minutes for export and delete", async () => {
    const { exportRoute, deleteRoute } = await routes();
    const cookie = await testLoginAs("pro_expired");
    await ageSessions(env.ids.pro_expired, 11);
    const exp = await call(exportRoute, "/api/account/export", { cookie });
    expect(exp.status).toBe(403);
    expect(((await exp.json()) as { error: { code: string } }).error.code).toBe("reauth_required");
    const del = await call(deleteRoute, "/api/account/delete", { method: "POST", body: { confirm: "DELETE" }, cookie });
    expect(del.status).toBe(403);
    const [still] = await env.tdb.db.select().from(t.user).where(eq(t.user.id, env.ids.pro_expired));
    expect(still).toBeDefined();
  });

  it("needs the typed confirmation", async () => {
    const { deleteRoute } = await routes();
    const cookie = await testLoginAs("free");
    const res = await call(deleteRoute, "/api/account/delete", { method: "POST", body: { confirm: "yes" }, cookie });
    expect(res.status).toBe(400);
  });

  it("deletes the account, cascades, clears cookies and keeps an anonymous audit entry", async () => {
    const { deleteRoute, progressRoute, exportRoute } = await routes();
    const userId = env.ids.free;
    const cookie = await testLoginAs("free");
    await call(progressRoute, "/api/progress", {
      method: "POST",
      body: { contentKey: "ai-system-design/rag/basics", kind: "bookmark" },
      cookie,
    });
    const res = await call(deleteRoute, "/api/account/delete", { method: "POST", body: { confirm: "DELETE" }, cookie });
    expect(res.status).toBe(200);
    expect(cookieHeader(res, cookie)).not.toMatch(/tts\.session_token/);

    for (const table of [t.session, t.account, t.progress, t.bookmark, t.entitlement, t.subscription]) {
      expect(await env.tdb.db.select().from(table).where(eq(table.userId, userId))).toEqual([]);
    }
    expect(await env.tdb.db.select().from(t.user).where(eq(t.user.id, userId))).toEqual([]);
    // Consent rows are kept without the user (T-045).
    expect(await env.tdb.db.select().from(t.consentLog).where(eq(t.consentLog.userId, userId))).toEqual([]);
    const audit = await env.tdb.db
      .select()
      .from(t.auditLog)
      .where(eq(t.auditLog.target, `user:${userId}`));
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain("@");
    // The old cookie is dead.
    expect((await call(exportRoute, "/api/account/export", { cookie })).status).toBe(401);
  });

  it("keeps consent records and the newsletter suppression record without the identity (T-045)", async () => {
    const db = env.tdb.db;
    const secret = "vitest-privacy-hash-secret-0123456789abcdef";
    const hash = (e: string) => emailHash(e, secret);
    const store = new PostgresNewsletterStore(db, undefined, hash);
    const [u] = await db
      .insert(t.user)
      .values({ name: "Leaving Reader", email: "leaving@example.com" })
      .returning({ id: t.user.id });
    await db.insert(t.consentLog).values({ userId: u.id, kind: "age_confirmation", textVersion: "2026-11-07" });
    // A linked, active subscription with its opt-in; and a second linked address that bounced.
    const { subscriber } = await store.subscribeVerified({
      email: "leaving@example.com",
      userId: u.id,
      source: "account",
      consentVersion: "2026-11-07",
    });
    const bounced = await store.suppress("leaving-old@example.com", "bounced");
    await db.update(t.newsletterSubscriber).set({ userId: u.id }).where(eq(t.newsletterSubscriber.id, bounced.id));

    // The export shows the account's consents and its newsletter consents.
    const exported = await exportUserData(db, u.id);
    expect(exported!.consents.map((c) => c.kind).sort()).toEqual(["age_confirmation", "newsletter_opt_in"]);

    await deleteAccount(db, u.id, { hashSecret: secret });

    // Consent rows: still there, no user, the keyed hash and the deletion time instead.
    const consents = await db
      .select()
      .from(t.consentLog)
      .where(eq(t.consentLog.subjectHash, await hash("leaving@example.com")));
    expect(consents.map((c) => [c.kind, c.textVersion]).sort()).toEqual([
      ["age_confirmation", "2026-11-07"],
      ["newsletter_opt_in", "2026-11-07"],
      ["newsletter_opt_in", "withdrawn"],
    ]);
    for (const c of consents) expect(c).toMatchObject({ userId: null, subjectDeletedAt: expect.any(Date) });

    // Newsletter rows: no address, no user, unsubscribed (the bounced one stays bounced), queued for the Resend erasure.
    const rows = await db
      .select()
      .from(t.newsletterSubscriber)
      .where(sql`${t.newsletterSubscriber.id} in (${subscriber.id}, ${bounced.id})`);
    expect(rows.map((r) => [r.email, r.userId, r.status, r.country]).sort()).toEqual([
      [null, null, "bounced", null],
      [null, null, "unsubscribed", null],
    ]);
    expect(JSON.stringify(rows)).not.toContain("leaving");
    const queued = await db.select().from(t.newsletterSync).where(eq(t.newsletterSync.subscriberId, subscriber.id));
    expect(queued).toHaveLength(1);

    // A returning address: the bounced one is still suppressed; the one that only left can sign up again (new consent).
    expect((await store.upsertPending({ email: "Leaving-Old@example.com", source: "archive" })).outcome).toBe(
      "suppressed"
    );
    expect(
      (
        await store.subscribeVerified({
          email: "leaving-old@example.com",
          userId: env.ids.admin,
          source: "account",
          consentVersion: "2026-11-07",
        })
      ).changed
    ).toBe(false);
    expect((await store.upsertPending({ email: "leaving@example.com", source: "archive" })).outcome).toBe(
      "send-confirmation"
    );
  });

  it("refuses to delete (changing nothing) when the hash secret is missing in production", async () => {
    const db = env.tdb.db;
    const [u] = await db
      .insert(t.user)
      .values({ name: "Stays", email: "stays@example.com" })
      .returning({ id: t.user.id });
    vi.stubEnv("APP_ENV", "production");
    vi.stubEnv("PRIVACY_HASH_SECRET", "");
    try {
      await expect(deleteAccount(db, u.id)).rejects.toThrow(/PRIVACY_HASH_SECRET/);
    } finally {
      vi.stubEnv("APP_ENV", "test");
      vi.stubEnv("PRIVACY_HASH_SECRET", "vitest-privacy-hash-secret-0123456789abcdef");
    }
    expect(await db.select().from(t.user).where(eq(t.user.id, u.id))).toHaveLength(1);
  });

  it("won't delete an account with a live subscription until billing can cancel it", async () => {
    const { deleteRoute } = await routes();
    const cookie = await testLoginAs("on_hold");
    const blocked = await call(deleteRoute, "/api/account/delete", {
      method: "POST",
      body: { confirm: "DELETE" },
      cookie,
    });
    expect(blocked.status).toBe(409);

    const db = env.tdb.db;
    const userId = env.ids.on_hold;
    const [sub] = await db.select().from(t.subscription).where(eq(t.subscription.userId, userId));
    await db.insert(t.payment).values({
      provider: "dodo",
      providerPaymentId: "pay_deleted_account",
      userId,
      subscriptionId: sub.id,
      status: "succeeded",
      currency: "USD",
      amountMinor: 900,
    });
    await db
      .insert(t.customer)
      .values({ userId, provider: "dodo", providerCustomerId: "cus_deleted_account" })
      .onConflictDoNothing();
    const [request] = await db
      .insert(t.refundRequest)
      .values({ userId, subscriptionId: sub.id, kind: "other", guaranteeEligible: false, note: "please call me" })
      .returning();

    const cancelled: string[] = [];
    setSubscriptionCanceller(async (s) => {
      cancelled.push(s.providerSubscriptionId);
    });
    const ok = await call(deleteRoute, "/api/account/delete", { method: "POST", body: { confirm: "DELETE" }, cookie });
    expect(ok.status).toBe(200);
    expect(cancelled).toEqual(["sub_test_on_hold"]);

    // A2: the subscription and payment records stay (8 years) without the user; the customer mapping goes.
    const [kept] = await db.select().from(t.subscription).where(eq(t.subscription.id, sub.id));
    expect(kept).toMatchObject({ userId: null, status: "cancelled", providerCancelledAt: expect.any(Date) });
    const [pay] = await db.select().from(t.payment).where(eq(t.payment.providerPaymentId, "pay_deleted_account"));
    expect(pay).toMatchObject({ userId: null, subscriptionId: sub.id });
    expect(await db.select().from(t.customer).where(eq(t.customer.providerCustomerId, "cus_deleted_account"))).toEqual(
      []
    );
    // The open refund request is closed, so its 3-year retention applies, and loses its note.
    const [closed] = await db.select().from(t.refundRequest).where(eq(t.refundRequest.id, request.id));
    expect(closed).toMatchObject({ userId: null, status: "closed", closedAt: expect.any(Date), note: null });
  });

  it("signs out everywhere", async () => {
    const { sessionsRoute, exportRoute } = await routes();
    const a = await testLoginAs("admin");
    const b = await testLoginAs("admin");
    const res = await call(sessionsRoute, "/api/account/sessions", { method: "DELETE", cookie: a });
    expect(res.status).toBe(200);
    expect(await env.tdb.db.select().from(t.session).where(eq(t.session.userId, env.ids.admin))).toEqual([]);
    expect((await call(exportRoute, "/api/account/export", { cookie: b })).status).toBe(401);
  });
});
