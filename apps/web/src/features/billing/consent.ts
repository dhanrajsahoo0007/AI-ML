import { legalRef } from "@/config/legal-versions";
import type { Plan } from "./events";
import { PLANS } from "./plans";

// The pre-checkout consent texts (plan §9.7; refund policy 2026-11-07: 7-day money-back guarantee; T-044, T-049).
// Shown on /checkout as unticked, required boxes for every purchase (simpler and safer than detecting EU/UK buyers,
// whose withdrawal waiver is mandatory; the guarantee applies on top of it), and logged in consent_log with their
// text version on every checkout start. Change the wording → bump the version.
//
// The automatic-renewal box (T-044) names the price and the interval, so its text depends on the plan and on the
// visitor's price estimate (checkout-summary.ts); its version records both, e.g.
// `auto-renewal-2026-12/pro_monthly/usd-9`, or `…/unpriced` while prices aren't announced. The server recomputes it
// from the same request and refuses a mismatch.
//
// A box that refers to a legal page carries that page's version (config/legal-versions.ts, governance review B5), e.g.
// `money-back-2026-11/refunds-2026-12-draft-3`: a new page version changes the box's version by itself, so a buyer
// with the old page open gets `consent_outdated` and agrees again.

const CHECKOUT_CONSENTS = {
  // T-049: purchases are for adults (Terms §2). Its own text version; the sign-in box keeps `age-2026-11`.
  adult: {
    kind: "age_confirmation",
    version: "checkout-adult-2026-12",
    text: "I am 18 or older.",
  },
  terms: {
    kind: "terms",
    // Names the Terms and the Privacy Policy, so it carries both versions (governance review B5).
    version: `checkout-terms-2026-11/${legalRef("terms")}/${legalRef("privacy")}`,
    text: "I agree to the Terms of Service and the Privacy Policy.",
  },
  immediateAccess: {
    kind: "eu_withdrawal_waiver",
    version: "withdrawal-waiver-2026-11",
    text: "I want my Pro access to start immediately, and I understand that I therefore lose my right to withdraw from the purchase (the 14-day withdrawal right for EU, EEA and UK buyers).",
  },
  moneyBackGuarantee: {
    kind: "terms",
    // States the refund policy, so it carries the Refund Policy's version.
    version: `money-back-2026-11/${legalRef("refunds")}`,
    text: "I understand the refund policy: a 7-day money-back guarantee on my first payment (and on a yearly renewal, within 7 days of the renewal charge), once per customer. Monthly renewals after the first month aren't refundable; I can cancel any time.",
  },
} as const;

export const AUTO_RENEWAL_VERSION = "auto-renewal-2026-12";

type ConsentKind = "age_confirmation" | "terms" | "eu_withdrawal_waiver" | "auto_renewal";

interface CheckoutConsent {
  key: CheckoutConsentKey;
  kind: ConsentKind;
  version: string;
  text: string;
}

/** Every box on /checkout, in the order shown. */
export const CHECKOUT_CONSENT_KEYS = [
  "adult",
  "terms",
  "autoRenewal",
  "immediateAccess",
  "moneyBackGuarantee",
] as const;
type CheckoutConsentKey = (typeof CHECKOUT_CONSENT_KEYS)[number];

/** "$9" → "usd-9", "$1,200.50" → "usd-1200.50": the price as it goes into a text version. */
function priceKey(price: string): string {
  return `usd-${price.replace(/[^0-9.]/g, "")}`;
}

/** The automatic-renewal box for a plan and the displayed price (null: prices not announced yet). */
export function autoRenewalConsent(plan: Plan, price: string | null): CheckoutConsent {
  const interval = PLANS[plan].interval;
  return {
    key: "autoRenewal",
    kind: "auto_renewal",
    version: `${AUTO_RENEWAL_VERSION}/${plan}/${price ? priceKey(price) : "unpriced"}`,
    text: price
      ? `I agree to be charged ${price} every ${interval} until I cancel (the estimated price for my region, plus applicable taxes; the payment page shows the exact amount before I pay).`
      : `I agree that Pro renews automatically and that I'll be charged every ${interval}, at the price shown on the payment page before I pay, until I cancel.`,
  };
}

/** The boxes for one checkout, in display order. */
export function checkoutConsents(plan: Plan, price: string | null): CheckoutConsent[] {
  return CHECKOUT_CONSENT_KEYS.map((key) =>
    key === "autoRenewal" ? autoRenewalConsent(plan, price) : { key, ...CHECKOUT_CONSENTS[key] }
  );
}
