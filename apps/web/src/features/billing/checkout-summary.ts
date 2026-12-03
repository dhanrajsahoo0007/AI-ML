import { resolveBasePrices, tierPrices } from "@/config/price-estimate";
import { REGION_COOKIE, visitorTier, type PriceTier } from "@/config/pricing-tiers";
import type { Plan } from "./events";
import { PLANS } from "./plans";

// What /checkout shows before the buyer goes to the provider (T-044, finding C5): the plan, the price estimate for
// the visitor's region (the same one /pricing shows: config/price-estimate.ts, tier from the `tts_region` cookie,
// then the IP country), the interval, that it renews automatically, and the next renewal date if they pay now.
// Pure, so the page and the checkout API compute the same thing from the same request.

export interface CheckoutSummary {
  plan: Plan;
  label: string;
  interval: "month" | "year";
  tier: PriceTier;
  /** "$9", the estimate in US dollars before tax; null while prices aren't announced. */
  price: string | null;
  /** Local and preview builds show sample prices until the real ones are set. */
  sample: boolean;
  /** The first renewal if the buyer pays at `now`. */
  renewsOn: Date;
}

/** One `interval` after `from`, in UTC; a day that doesn't exist in the target month becomes its last day. */
export function nextRenewal(from: Date, interval: "month" | "year"): Date {
  const y = from.getUTCFullYear() + (interval === "year" ? 1 : 0);
  const m = from.getUTCMonth() + (interval === "month" ? 1 : 0);
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      y,
      m,
      Math.min(from.getUTCDate(), lastDay),
      from.getUTCHours(),
      from.getUTCMinutes(),
      from.getUTCSeconds(),
      from.getUTCMilliseconds()
    )
  );
}

export function checkoutSummary(
  plan: Plan,
  visitor: { regionCookie?: string | null; country?: string | null },
  options: { now?: Date; appEnv?: string } = {}
): CheckoutSummary {
  const { interval, label } = PLANS[plan];
  const tier = visitorTier(visitor);
  const prices = tierPrices(tier, resolveBasePrices(options.appEnv ?? process.env.APP_ENV));
  return {
    plan,
    label,
    interval,
    tier,
    price: prices ? (interval === "month" ? prices.monthly : prices.yearly) : null,
    sample: prices?.sample ?? false,
    renewsOn: nextRenewal(options.now ?? new Date(), interval),
  };
}

/** The `tts_region` value from a Cookie header (the checkout API reads the same cookie the page did). */
export function regionCookieFrom(cookieHeader: string | null | undefined): string | null {
  for (const part of (cookieHeader ?? "").split(";")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq).trim() === REGION_COOKIE) return part.slice(eq + 1).trim();
  }
  return null;
}
