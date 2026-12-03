import { business } from "./business";
import { formatUsd, parseUsd, tierPriceUsd, type PriceTier } from "./pricing-tiers";

// The displayed price estimate (plan §9.5), shared by the pricing page and the checkout step (T-044) so both always
// show the same number. Base (tier A) prices in USD come from config/business.ts. Until they are set, local and
// preview builds show sample prices (the same ones the local payments sandbox charges, scripts/dev-payments.ts) so
// the paid flow can be tried end to end; staging and production never show a sample (null: "Price announced at
// launch" on the pricing page, a price-free renewal text at checkout). The merchant of record sets the final
// price from the buyer's billing country and adds tax, so every value here is an estimate.

interface BasePrices {
  monthly: number;
  yearly: number;
  /** True for the local/preview sample prices. */
  sample: boolean;
}

const SAMPLE: BasePrices = { monthly: 9, yearly: 90, sample: true };

/** The base prices, or null when they aren't announced. Throws on a set but malformed price (fails the build). */
export function resolveBasePrices(
  appEnv: string | undefined = process.env.APP_ENV,
  values: { PRICE_MONTHLY_USD: string; PRICE_YEARLY_USD: string } = business
): BasePrices | null {
  const set = !values.PRICE_MONTHLY_USD.includes("TODO") && !values.PRICE_YEARLY_USD.includes("TODO");
  if (!set) return appEnv === "local" || appEnv === "preview" ? SAMPLE : null;
  const monthly = parseUsd(values.PRICE_MONTHLY_USD);
  const yearly = parseUsd(values.PRICE_YEARLY_USD);
  if (monthly === null || yearly === null) {
    throw new Error('config/business.ts: PRICE_MONTHLY_USD and PRICE_YEARLY_USD must be USD amounts such as "$9"');
  }
  return { monthly, yearly, sample: false };
}

export interface TierPrices {
  monthly: string;
  yearly: string;
  sample: boolean;
}

/** A tier's estimated prices, formatted ("$9"); null when prices aren't announced. */
export function tierPrices(tier: PriceTier, base: BasePrices | null): TierPrices | null {
  if (!base) return null;
  return {
    monthly: formatUsd(tierPriceUsd(base.monthly, tier)),
    yearly: formatUsd(tierPriceUsd(base.yearly, tier)),
    sample: base.sample,
  };
}
