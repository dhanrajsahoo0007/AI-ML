import { z } from "zod";
import { publicNav, SUBSCRIBE_KIND } from "../sections/public";
import { log } from "@/server/log";
import { TURNSTILE_ACTION } from "./turnstile-config";

// Cloudflare Turnstile for the anonymous sign-up (plan §15.2 step 1, §11.6). Off unless configured:
//   TURNSTILE_SECRET_KEY            server: the subscribe API verifies a token with Siteverify
//   NEXT_PUBLIC_TURNSTILE_SITE_KEY  build: the sign-up form lazy-loads the widget (signup-form.client.tsx)
// Set both or neither. With only the secret, every anonymous sign-up fails the check.
//
// Required in production while the newsletter section is `on` (governance T-062): there a missing
// TURNSTILE_SECRET_KEY fails the config check (turnstileConfig) and sign-ups fail closed with 503
// `captcha_unavailable` plus a `turnstile_not_configured` error log, instead of silently running without a bot
// check. Confirm and unsubscribe never use the verifier, so they keep working.

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Turnstile tokens are at most 2048 characters. */
export const TURNSTILE_TOKEN_MAX = 2048;

export type CaptchaResult = { ok: true } | { ok: false; reason: "missing" | "rejected" | "unavailable" };

export interface CaptchaVerifier {
  verify(token: string | undefined, ip: string): Promise<CaptchaResult>;
}

const siteverifySchema = z.object({
  success: z.boolean(),
  action: z.string().optional(),
  "error-codes": z.array(z.string()).optional(),
});

export class TurnstileVerifier implements CaptchaVerifier {
  constructor(
    private readonly secret: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly timeoutMs = 5_000
  ) {}

  async verify(token: string | undefined, ip: string): Promise<CaptchaResult> {
    if (!token) return { ok: false, reason: "missing" };
    const form = new FormData();
    form.set("secret", this.secret);
    form.set("response", token);
    if (ip && ip !== "unknown") form.set("remoteip", ip);
    let body: unknown;
    try {
      const res = await this.fetchImpl(SITEVERIFY, {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!res.ok) return { ok: false, reason: "unavailable" };
      body = await res.json();
    } catch {
      return { ok: false, reason: "unavailable" };
    }
    const parsed = siteverifySchema.safeParse(body);
    if (!parsed.success) return { ok: false, reason: "unavailable" };
    if (!parsed.data.success) return { ok: false, reason: "rejected" };
    if (parsed.data.action !== undefined && parsed.data.action !== TURNSTILE_ACTION) {
      return { ok: false, reason: "rejected" };
    }
    return { ok: true };
  }
}

export class TurnstileNotConfiguredError extends Error {
  override name = "TurnstileNotConfiguredError";
}

interface TurnstileContext {
  /** The build's APP_ENV (next.config.ts inlines it). */
  appEnv: string | undefined;
  /** Whether the newsletter section is `on` in this build. */
  newsletterOn: boolean;
}

function buildContext(): TurnstileContext {
  return {
    appEnv: process.env.APP_ENV,
    newsletterOn: publicNav().some((l) => l.kind === SUBSCRIBE_KIND),
  };
}

/**
 * The config check: the secret when it is set; null when Turnstile may be off here; throws
 * TurnstileNotConfiguredError in production with the newsletter section `on` and no secret.
 */
export function turnstileConfig(
  env: NodeJS.ProcessEnv = process.env,
  context: TurnstileContext = buildContext()
): { secret: string } | null {
  const secret = z.string().trim().min(1).safeParse(env.TURNSTILE_SECRET_KEY);
  if (secret.success) return { secret: secret.data };
  if (context.appEnv === "production" && context.newsletterOn) {
    throw new TurnstileNotConfiguredError(
      "TURNSTILE_SECRET_KEY is not set, but the newsletter section is on in production"
    );
  }
  return null;
}

/** Stands in for the verifier when the config check failed: every sign-up is refused as `unavailable` (503). */
class MissingTurnstile implements CaptchaVerifier {
  constructor(private readonly reason: string) {}

  async verify(): Promise<CaptchaResult> {
    log.error("turnstile_not_configured", { route: "/api/newsletter/subscribe", reason: this.reason });
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * The verifier when TURNSTILE_SECRET_KEY is set; null (no check) where Turnstile is optional; a verifier that refuses
 * every sign-up where it is required but missing (production with the newsletter on).
 */
export function turnstileFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  context: TurnstileContext = buildContext()
): CaptchaVerifier | null {
  try {
    const config = turnstileConfig(env, context);
    return config ? new TurnstileVerifier(config.secret) : null;
  } catch (e) {
    if (e instanceof TurnstileNotConfiguredError) return new MissingTurnstile(e.message);
    throw e;
  }
}
