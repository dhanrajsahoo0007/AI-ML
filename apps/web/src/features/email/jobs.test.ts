import { describe, expect, it } from "vitest";
import { buildEmail, emailJobSchema, type EmailJob } from "./jobs";

const confirm: EmailJob = {
  v: 1,
  kind: "newsletter.confirm",
  to: "ada@example.com",
  idempotencyKey: "newsletter.confirm:0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
  data: {
    confirmUrl: "https://site.example/n/confirm?token=a.b",
    unsubscribeUrl: "https://site.example/n/unsubscribe?token=c.d",
  },
};

const welcome: EmailJob = {
  v: 1,
  kind: "newsletter.welcome",
  to: "ada@example.com",
  idempotencyKey: "newsletter.welcome:sub_1:1762560000000",
  data: {
    archiveUrl: "https://site.example/n",
    unsubscribeUrl: "https://site.example/n/unsubscribe?token=c.d",
    oneClickUrl: "https://site.example/api/n/unsubscribe?token=c.d",
  },
};

const reminder: EmailJob = {
  v: 1,
  kind: "billing.renewal-reminder",
  to: "free@users.tokenstoscale.test",
  idempotencyKey: "billing.renewal-reminder:sub_9:1763164800000",
  data: {
    name: "Ada",
    renewsOn: "November 15, 2026",
    price: "€90.00",
    manageUrl: "https://site.example/account/billing",
  },
};

const refundData = {
  requestId: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
  kind: "withdrawal" as const,
  note: "Not for me",
  receivedAt: "3 December 2026, 14:05 UTC",
  plan: "Pro monthly",
  guarantee: "Applies until 9 December 2026",
  customerEmail: "ada@example.com",
  customerName: "Ada",
  providerSubscriptionId: "sub_1",
};

const refundNotice: EmailJob = {
  v: 1,
  kind: "billing.refund-request",
  to: "billing@site.example",
  idempotencyKey: "billing.refund-request:0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
  data: refundData,
};

const refundReceipt: EmailJob = {
  v: 1,
  kind: "billing.refund-request-receipt",
  to: "ada@example.com",
  idempotencyKey: "billing.refund-request-receipt:0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
  data: refundData,
};

describe("email job schema", () => {
  it("accepts every kind", () => {
    for (const job of [confirm, welcome, reminder, refundNotice, refundReceipt]) {
      expect(emailJobSchema.parse(job)).toEqual(job);
    }
  });

  it("refuses a refund request note over 500 characters", () => {
    const long = { ...refundNotice, data: { ...refundData, note: "x".repeat(501) } };
    expect(emailJobSchema.safeParse(long).success).toBe(false);
  });

  it("rejects an unknown kind, another version, or data of the wrong kind", () => {
    expect(emailJobSchema.safeParse({ ...confirm, kind: "newsletter.issue" }).success).toBe(false);
    expect(emailJobSchema.safeParse({ ...confirm, v: 2 }).success).toBe(false);
    expect(emailJobSchema.safeParse({ ...confirm, data: welcome.data }).success).toBe(false);
    expect(emailJobSchema.safeParse(null).success).toBe(false);
    expect(emailJobSchema.safeParse("not json").success).toBe(false);
  });

  it("rejects non-http links, a non-address recipient and an idempotency key that could carry an address", () => {
    const bad = (patch: Record<string, unknown>) => emailJobSchema.safeParse({ ...confirm, ...patch }).success;
    expect(bad({ data: { ...confirm.data, confirmUrl: "javascript:alert(1)" } })).toBe(false);
    expect(bad({ to: "not an address" })).toBe(false);
    expect(bad({ idempotencyKey: "" })).toBe(false);
    expect(bad({ idempotencyKey: "a@example.com" })).toBe(false);
    expect(bad({ idempotencyKey: "k".repeat(257) })).toBe(false);
  });
});

describe("buildEmail", () => {
  it("renders each kind with its template, the recipient and the idempotency key", async () => {
    const m = await buildEmail(confirm);
    expect(m).toMatchObject({
      to: "ada@example.com",
      template: "confirm-subscription",
      idempotencyKey: confirm.idempotencyKey,
    });
    expect(m.text).toContain("https://site.example/n/confirm?token=a.b");

    const w = await buildEmail(welcome);
    expect(w.template).toBe("welcome");
    expect(w.headers?.["List-Unsubscribe"]).toBe("<https://site.example/api/n/unsubscribe?token=c.d>");

    const r = await buildEmail(reminder);
    expect(r).toMatchObject({ template: "renewal-reminder", subject: expect.stringContaining("November 15, 2026") });
    expect(r.text).toMatch(/€90\.00/);

    const notice = await buildEmail(refundNotice);
    expect(notice).toMatchObject({ template: "refund-request-notice", replyTo: "ada@example.com" });
    expect(notice.text).toContain("Withdrawal from the contract");
    expect(notice.text).toContain("Not for me");
    const receipt = await buildEmail(refundReceipt);
    expect(receipt).toMatchObject({ template: "refund-request-receipt", to: "ada@example.com" });
    expect(receipt.text).toContain("3 December 2026, 14:05 UTC");
    expect(receipt.text).toContain("doesn't cancel your subscription or issue a refund by itself");
  });
});
