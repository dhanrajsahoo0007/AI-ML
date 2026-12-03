import { describe, expect, it } from "vitest";
import { resolveBasePrices, tierPrices } from "@/config/price-estimate";
import { checkoutSummary, nextRenewal, regionCookieFrom } from "./checkout-summary";
import { AUTO_RENEWAL_VERSION, CHECKOUT_CONSENT_KEYS, autoRenewalConsent, checkoutConsents } from "./consent";

// T-044 / T-049: what /checkout shows and asks before the buyer leaves for the provider.

describe("nextRenewal", () => {
  it("adds one month or one year in UTC, keeping the time of day", () => {
    expect(nextRenewal(new Date("2026-12-03T14:05:00Z"), "month").toISOString()).toBe("2027-01-03T14:05:00.000Z");
    expect(nextRenewal(new Date("2026-12-03T14:05:00Z"), "year").toISOString()).toBe("2027-12-03T14:05:00.000Z");
  });

  it("moves a day the next month doesn't have to its last day", () => {
    expect(nextRenewal(new Date("2027-01-31T00:00:00Z"), "month").toISOString()).toBe("2027-02-28T00:00:00.000Z");
    expect(nextRenewal(new Date("2028-01-31T00:00:00Z"), "month").toISOString()).toBe("2028-02-29T00:00:00.000Z");
    expect(nextRenewal(new Date("2028-02-29T00:00:00Z"), "year").toISOString()).toBe("2029-02-28T00:00:00.000Z");
  });
});

describe("checkoutSummary", () => {
  const now = new Date("2026-12-03T10:00:00Z");

  it("shows the pricing page's estimate for the visitor's region, the interval and the next renewal", () => {
    const us = checkoutSummary("pro_monthly", { country: "US" }, { now, appEnv: "preview" });
    expect(us).toMatchObject({ label: "Pro monthly", interval: "month", tier: "A", price: "$9", sample: true });
    expect(us.renewsOn.toISOString()).toBe("2027-01-03T10:00:00.000Z");
    // The same numbers /pricing shows for that tier.
    const india = checkoutSummary("pro_yearly", { country: "IN" }, { now, appEnv: "preview" });
    expect(india.tier).toBe("C");
    expect(india.price).toBe(tierPrices("C", resolveBasePrices("preview"))!.yearly);
  });

  it("lets the region cookie win over the IP country, as middleware does", () => {
    expect(checkoutSummary("pro_monthly", { regionCookie: "in", country: "US" }, { appEnv: "preview" }).tier).toBe("C");
    expect(checkoutSummary("pro_monthly", { regionCookie: "zz!", country: "PL" }, { appEnv: "preview" }).tier).toBe(
      "B"
    );
  });

  it("has no price while prices aren't announced (staging, production)", () => {
    for (const appEnv of ["staging", "production"]) {
      expect(checkoutSummary("pro_monthly", { country: "US" }, { appEnv })).toMatchObject({
        price: null,
        sample: false,
      });
    }
  });
});

describe("regionCookieFrom", () => {
  it("reads the region cookie from a Cookie header", () => {
    expect(regionCookieFrom("a=1; tts_region=IN; b=2")).toBe("IN");
    expect(regionCookieFrom("tts_regionx=IN")).toBeNull();
    expect(regionCookieFrom(null)).toBeNull();
  });
});

describe("checkout consents", () => {
  it("has every box in order: adult, terms, automatic renewal, withdrawal waiver, refund policy", () => {
    const boxes = checkoutConsents("pro_monthly", "$9");
    expect(boxes.map((b) => b.key)).toEqual([...CHECKOUT_CONSENT_KEYS]);
    expect(boxes.map((b) => b.kind)).toEqual([
      "age_confirmation",
      "terms",
      "auto_renewal",
      "eu_withdrawal_waiver",
      "terms",
    ]);
    expect(boxes[0]).toMatchObject({ text: "I am 18 or older.", version: "checkout-adult-2026-12" });
  });

  it("names the price and the interval in the automatic-renewal box, and records both in its version", () => {
    const monthly = autoRenewalConsent("pro_monthly", "$9");
    expect(monthly.text).toMatch(/^I agree to be charged \$9 every month until I cancel/);
    expect(monthly.text).toContain("plus applicable taxes");
    expect(monthly.version).toBe(`${AUTO_RENEWAL_VERSION}/pro_monthly/usd-9`);
    const yearly = autoRenewalConsent("pro_yearly", "$1,200.50");
    expect(yearly.text).toMatch(/^I agree to be charged \$1,200\.50 every year until I cancel/);
    expect(yearly.version).toBe(`${AUTO_RENEWAL_VERSION}/pro_yearly/usd-1200.50`);
    // Versions fit the checkout API's 64-character limit.
    expect(yearly.version.length).toBeLessThanOrEqual(64);
  });

  it("falls back to a price-free text while prices aren't set", () => {
    const c = autoRenewalConsent("pro_yearly", null);
    expect(c.text).toBe(
      "I agree that Pro renews automatically and that I'll be charged every year, at the price shown on the payment page before I pay, until I cancel."
    );
    expect(c.version).toBe(`${AUTO_RENEWAL_VERSION}/pro_yearly/unpriced`);
  });
});
