import type { Metadata } from "next";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Container, PageHeader } from "@/components/ui/editorial";
import { MOR_NOTICE } from "@/config/business";
import { REGION_COOKIE } from "@/config/pricing-tiers";
import {
  PLAN_IDS,
  checkoutConfigured,
  checkoutConsents,
  checkoutSummary,
  requestCountry,
  type Plan,
} from "@/features/billing";
import { CheckoutForm } from "@/features/billing/checkout-form.client";
import { serverEnv } from "@/server/env";

// The pre-checkout step (plan §9.7, T-044, T-049). Before the buyer leaves for the provider it shows the plan, the
// price estimate for their region (the same one /pricing shows), the interval, that it renews automatically, and
// the next renewal date; then unticked, required boxes: 18 or older, terms, automatic renewal at that price,
// "access starts immediately and I lose the withdrawal right", and the 7-day money-back guarantee terms, each
// logged with its text version when the buyer continues. Dynamic (per request: session cookie, region and
// provider configuration), but it never reads the database: the checkout API checks the session, recomputes the
// price and logs the consents.

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Checkout", robots: { index: false, follow: false } };

type Search = Promise<Record<string, string | string[] | undefined>>;

const SESSION_COOKIE = /^(?:__Secure-)?tts\.session_token$/;

const date = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default async function CheckoutPage({ searchParams }: { searchParams: Search }) {
  if (process.env.PAYWALL !== "on") notFound();
  const raw = (await searchParams).plan;
  const plan: Plan = PLAN_IDS.includes(raw as Plan) ? (raw as Plan) : "pro_monthly";
  const jar = await cookies();
  const signedIn = jar.getAll().some((c) => SESSION_COOKIE.test(c.name));
  if (!signedIn) redirect(`/sign-in?callbackURL=${encodeURIComponent(`/checkout?plan=${plan}`)}`);
  const open = checkoutConfigured(serverEnv());
  const summary = checkoutSummary(plan, {
    regionCookie: jar.get(REGION_COOKIE)?.value,
    country: requestCountry(await headers()),
  });
  const every = summary.interval === "year" ? "year" : "month";

  return (
    <Container className="max-w-2xl py-14 sm:py-20">
      <PageHeader
        eyebrow="Checkout"
        title={summary.label}
        lead="Check your plan, then confirm the boxes below. You pay on the next page, run by our reseller."
      />
      <section aria-labelledby="order-summary" className="mt-8 rounded-2xl border border-hairline bg-paper p-6">
        <h2 id="order-summary" className="text-[15px] font-semibold text-ink">
          Your order
        </h2>
        <dl className="mt-4 grid gap-4 text-[15px] sm:grid-cols-2" data-testid="checkout-summary">
          <div>
            <dt className="text-muted-foreground">Plan</dt>
            <dd className="mt-1 text-ink">{summary.label}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Price</dt>
            <dd className="mt-1 text-ink" data-testid="checkout-price">
              {summary.price ? (
                <>
                  {summary.price} per {every}, plus applicable taxes
                </>
              ) : (
                "Shown on the payment page before you pay"
              )}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Billing</dt>
            <dd className="mt-1 text-ink" data-testid="checkout-interval">
              Every {every}. Renews automatically until you cancel.
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Next renewal</dt>
            <dd className="mt-1 text-ink" data-testid="checkout-renewal">
              {date(summary.renewsOn)}, if you pay today
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground" data-testid="checkout-price-note">
          {summary.price
            ? "The price is our estimate for your region, in US dollars. Dodo Payments sets the final price from the billing country of your payment method and shows the exact amount, in your currency and with any tax, before you pay."
            : "Dodo Payments shows the exact price, in your currency and with any tax, before you pay."}
          {summary.sample && " Sample price for testing on this build; the real price is set in config/business.ts."}
        </p>
      </section>
      {open ? (
        <CheckoutForm
          plan={plan}
          consents={checkoutConsents(plan, summary.price).map(({ key, version, text }) => ({ key, version, text }))}
        />
      ) : (
        <p
          role="status"
          className="mt-8 rounded-xl border border-hairline bg-paper-2 p-4 text-[15px] text-ink"
          data-testid="checkout-closed"
        >
          Payments aren&apos;t open yet. Everything free is open now.
        </p>
      )}
      <p className="mt-6 text-[14px] leading-relaxed text-muted-foreground">
        Cancel any time from Account → Billing; you keep Pro until the end of the period you&apos;ve paid for. We email
        a reminder 7 days before every yearly renewal. Read the{" "}
        <Link href="/legal/terms" className="underline underline-offset-2 hover:text-ink">
          Terms
        </Link>
        ,{" "}
        <Link href="/legal/privacy" className="underline underline-offset-2 hover:text-ink">
          Privacy Policy
        </Link>{" "}
        and{" "}
        <Link href="/legal/refunds" className="underline underline-offset-2 hover:text-ink">
          Refund Policy
        </Link>
        .
      </p>
      <p className="mt-4 text-[13px] italic text-muted-foreground">{MOR_NOTICE}</p>
    </Container>
  );
}
