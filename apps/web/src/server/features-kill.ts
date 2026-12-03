// Runtime feature kill switch (governance T-054, finding A9). FEATURES_KILL is a Worker secret holding a comma list
// of the features below; each named feature answers 503 with Retry-After at once, no rebuild:
//
//   checkout           POST /api/billing/checkout (no new payments start)
//   sign-in            starting a sign-in and the OAuth callback (route() on /api/auth/*, Better Auth's own hook,
//                      the test and dev logins); signed-in users keep their sessions and can sign out
//   newsletter-signup  POST /api/newsletter/subscribe and /confirm, and "subscribe with your account" (unsubscribing
//                      always works)
//   api-writes         every POST, PUT, PATCH and DELETE through route(), webhooks included (their senders retry),
//                      except the one-click unsubscribe (`killable: false`; the law and the mail providers require
//                      it to work) and signing out (it only ends a session)
//
// `npx wrangler secret put FEATURES_KILL --env production` with e.g. `checkout,newsletter-signup`; undo with
// `wrangler secret delete`. Parsed like SECTIONS_KILL (server/edge/sections-gate.ts parseKillList): trimmed, lower
// case, unknown names ignored. Read per request (OpenNext copies secrets into process.env per request).

export const KILLABLE_FEATURES = ["checkout", "sign-in", "newsletter-signup", "api-writes"] as const;

export type KillableFeature = (typeof KILLABLE_FEATURES)[number];

/** Seconds a client should wait before trying again (same as the section maintenance page). */
export const FEATURE_RETRY_AFTER_SEC = 300;

const MESSAGES: Record<KillableFeature, string> = {
  checkout: "Checkout is paused for a short while. Nothing was charged. Please try again later.",
  "sign-in": "Signing in is paused for a short while. Please try again later.",
  "newsletter-signup": "Newsletter sign-up is paused for a short while. Please try again later.",
  "api-writes": "Saving changes is paused for a short while. Please try again later.",
};

function isKillable(value: string): value is KillableFeature {
  return (KILLABLE_FEATURES as readonly string[]).includes(value);
}

/** `" Checkout, sign-in ,bogus"` → {checkout, sign-in}. */
export function parseFeaturesKill(value: string | undefined): Set<KillableFeature> {
  if (!value) return new Set();
  return new Set(
    value
      .split(",")
      .map((k) => k.trim().toLowerCase())
      .filter(isKillable)
  );
}

/** Whether FEATURES_KILL names `feature`. */
export function featureKilled(
  feature: KillableFeature,
  value: string | undefined = process.env.FEATURES_KILL
): boolean {
  return parseFeaturesKill(value).has(feature);
}

/** The plain message shown while `feature` is switched off. */
export function featureKilledMessage(feature: KillableFeature): string {
  return MESSAGES[feature];
}
