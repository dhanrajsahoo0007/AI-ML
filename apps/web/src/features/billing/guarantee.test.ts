import { describe, expect, it } from "vitest";
import { GUARANTEE_DAYS, isGuaranteeEligible, type PaymentRecord } from "./guarantee";

const now = new Date("2026-11-20T12:00:00Z");
const DAY = 86_400_000;
const ago = (days: number) => new Date(now.getTime() - days * DAY);
const pay = (days: number, over: Partial<PaymentRecord> = {}): PaymentRecord => ({
  status: "succeeded",
  createdAt: ago(days),
  plan: "pro_monthly",
  subscriptionId: "sub-1",
  ...over,
});

describe("isGuaranteeEligible (7-day money-back guarantee)", () => {
  it("first payment, monthly or yearly, within 7 days", () => {
    expect(isGuaranteeEligible([pay(2)], now)).toEqual({
      eligible: true,
      kind: "first_payment",
      until: ago(2 - GUARANTEE_DAYS),
    });
    expect(isGuaranteeEligible([pay(6.9, { plan: "pro_yearly" })], now)).toMatchObject({
      eligible: true,
      kind: "first_payment",
    });
  });

  it("not after the 7 days", () => {
    expect(isGuaranteeEligible([pay(7)], now)).toEqual({ eligible: false, reason: "window_passed" });
    expect(isGuaranteeEligible([pay(30)], now)).toEqual({ eligible: false, reason: "window_passed" });
  });

  it("a yearly renewal within 7 days of the charge", () => {
    const payments = [pay(370, { plan: "pro_yearly" }), pay(3, { plan: "pro_yearly" })];
    expect(isGuaranteeEligible(payments, now)).toMatchObject({ eligible: true, kind: "yearly_renewal" });
    expect(isGuaranteeEligible([pay(370, { plan: "pro_yearly" }), pay(8, { plan: "pro_yearly" })], now)).toMatchObject({
      eligible: false,
      reason: "window_passed",
    });
  });

  it("never a monthly renewal", () => {
    expect(isGuaranteeEligible([pay(33), pay(2)], now)).toEqual({ eligible: false, reason: "monthly_renewal" });
    // Monthly → yearly upgrade: the yearly charge is a renewal of a yearly plan, so it qualifies.
    expect(isGuaranteeEligible([pay(33), pay(2, { plan: "pro_yearly" })], now)).toMatchObject({
      eligible: true,
      kind: "yearly_renewal",
    });
  });

  it("once per customer: an earlier refund that ended access closes it", () => {
    // A full refund of the payment for the then-current period (nothing else paid for it) ended Pro.
    expect(isGuaranteeEligible([pay(40, { status: "refunded" }), pay(1, { subscriptionId: "sub-2" })], now)).toEqual({
      eligible: false,
      reason: "already_refunded",
    });
    expect(isGuaranteeEligible([pay(3, { status: "refunded" }), pay(1, { subscriptionId: "sub-2" })], now)).toEqual({
      eligible: false,
      reason: "already_refunded",
    });
    // The same on unlinked payments (no subscription row yet): the older charge does not pay for the same period.
    expect(
      isGuaranteeEligible(
        [pay(40, { subscriptionId: null }), pay(3, { status: "refunded", subscriptionId: null })],
        now
      )
    ).toEqual({ eligible: false, reason: "already_refunded" });
  });

  // Governance hardening A2 (2026-12-04): only a refund that ended access uses up the guarantee.
  it("a partial refund does not use up the guarantee", () => {
    expect(isGuaranteeEligible([pay(1, { status: "partially_refunded" })], now)).toEqual({
      eligible: true,
      kind: "first_payment",
      until: ago(1 - GUARANTEE_DAYS),
    });
    expect(isGuaranteeEligible([pay(40, { status: "partially_refunded" }), pay(2)], now)).toEqual({
      eligible: false,
      reason: "monthly_renewal",
    });
  });

  it("the refund of a duplicate charge does not use up the guarantee", () => {
    // Two charges a day apart for the same period; the second is refunded in full and Pro is kept.
    const payments = [pay(3), pay(2, { status: "refunded" })];
    expect(isGuaranteeEligible(payments, now)).toEqual({ eligible: true, kind: "first_payment", until: ago(-4) });
    // Refunded first, kept second: the kept charge is still the first payment.
    expect(isGuaranteeEligible([pay(3, { status: "refunded" }), pay(2)], now)).toMatchObject({
      eligible: true,
      kind: "first_payment",
    });
  });

  it("the refund of an earlier period's payment after a renewal does not use it up", () => {
    const payments = [pay(370, { plan: "pro_yearly", status: "refunded" }), pay(3, { plan: "pro_yearly" })];
    expect(isGuaranteeEligible(payments, now)).toMatchObject({ eligible: true, kind: "first_payment" });
  });

  it("a payment of another subscription does not cover a refund", () => {
    // sub-1's only payment was refunded in full (Pro ended); sub-2 started later and is not the same period.
    const payments = [pay(5, { status: "refunded" }), pay(4, { subscriptionId: "sub-2" })];
    expect(isGuaranteeEligible(payments, now)).toEqual({ eligible: false, reason: "already_refunded" });
  });

  it("no payment, failed payments only, or a disputed latest payment", () => {
    expect(isGuaranteeEligible([], now)).toEqual({ eligible: false, reason: "no_payment" });
    expect(isGuaranteeEligible([pay(1, { status: "failed" })], now)).toEqual({ eligible: false, reason: "no_payment" });
    expect(isGuaranteeEligible([pay(1, { status: "disputed" })], now)).toEqual({ eligible: false, reason: "disputed" });
    // Failed retries don't count as charges: the first successful one is still the first payment.
    expect(isGuaranteeEligible([pay(3, { status: "failed" }), pay(1)], now)).toMatchObject({
      eligible: true,
      kind: "first_payment",
    });
  });
});
