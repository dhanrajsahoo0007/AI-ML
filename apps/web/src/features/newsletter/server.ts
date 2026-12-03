import "server-only";
import { z } from "zod";
import { SITE_URL } from "../../config/business";
import type { EmailQueueProducer, EmailSender } from "../email";
import { contactsFor, EmailNotConfiguredError, emailSenderFor } from "../email";
import { publicNav, SUBSCRIBE_KIND as NEWSLETTER_KIND } from "../sections/public";
import { APP_ENVS, type AppEnv } from "../sections/schema";
import type { Db } from "@/server/db/client";
import { databaseUrl } from "@/server/db/config";
import { emailHash, privacyHashSecret, PrivacyHashNotConfiguredError } from "@/server/db/email-hash";
import { cloudflareBindings } from "@/server/env";
import { parseKillList } from "@/server/edge/sections-gate";
import { checkRateLimit } from "@/server/http";
import { log } from "@/server/log";
import { processNewsletterSync, segmentsFrom } from "./list-sync";
import type { RateLimiter } from "./rate-limit";
import type { NewsletterDeps } from "./service";
import { MemoryNewsletterStore, type NewsletterStore } from "./store";
import { PostgresNewsletterStore } from "./store-postgres";
import { turnstileFromEnv } from "./turnstile";

// Wires the newsletter ports for the API routes and the email-preferences page:
//   store    Postgres (PostgresNewsletterStore) whenever a database is configured (DATABASE_URL or the
//            Hyperdrive binding); in-memory, per process, only for APP_ENV=local without a database (the
//            per-address cool-down must survive isolates, so deployed environments refuse the memory store)
//   queue    the EMAIL_QUEUE binding when the Worker has one; emails then go through the queue consumer
//   sender   Resend when RESEND_API_KEY is set, otherwise the dev sender (logs + .eml outbox) outside production;
//            used for inline sends, i.e. whenever there is no queue binding
//   limiter  the route() wrapper's limiter (server/rate-limit.ts: Workers binding, memory fallback)
//   captcha  Turnstile when TURNSTILE_SECRET_KEY is set, otherwise none
//   secret   NEWSLETTER_TOKEN_SECRET; a fixed dev secret is allowed only when APP_ENV=local
//
// Nothing here runs during a content page render: only app/api/** and the account pages import it.

export class NotConfiguredError extends Error {}

/** Site path of the API routes (app/api/newsletter). */
const API_BASE = "/api/newsletter";

/**
 * The environment this build was made for. next.config.ts inlines APP_ENV into the server bundles; the registry
 * (which reads YAML from disk) is not imported here, so the API routes carry no file-system code.
 */
function currentAppEnv(): AppEnv {
  const env = process.env.APP_ENV;
  return (APP_ENVS as readonly string[]).includes(env ?? "") ? (env as AppEnv) : "production";
}

const DEV_SECRET = "local-dev-only-newsletter-token-secret-0000";

const envSchema = z.object({
  NEWSLETTER_TOKEN_SECRET: z.string().min(32, "NEWSLETTER_TOKEN_SECRET must be at least 32 characters").optional(),
  RESEND_WEBHOOK_SECRET: z.string().startsWith("whsec_", "RESEND_WEBHOOK_SECRET must start with whsec_").optional(),
});

/** The section's href when it is `on` in this build (next.config.ts inlines the public nav), else null. */
export function newsletterHref(): string | null {
  return publicNav().find((l) => l.kind === NEWSLETTER_KIND)?.href ?? null;
}

/**
 * Whether the SECTIONS_KILL kill switch names the newsletter section. Middleware only covers pages, so the API
 * routes check it themselves (security review L8).
 */
export function newsletterKilled(killList: string | undefined = process.env.SECTIONS_KILL): boolean {
  const key = publicNav().find((l) => l.kind === NEWSLETTER_KIND)?.key;
  return Boolean(key) && parseKillList(killList).includes(`/${key}`);
}

export function tokenSecret(env: NodeJS.ProcessEnv = process.env, appEnv = currentAppEnv()): string {
  const parsed = envSchema.parse({ NEWSLETTER_TOKEN_SECRET: env.NEWSLETTER_TOKEN_SECRET || undefined });
  if (parsed.NEWSLETTER_TOKEN_SECRET) return parsed.NEWSLETTER_TOKEN_SECRET;
  if (appEnv === "local") return DEV_SECRET;
  throw new NotConfiguredError(`NEWSLETTER_TOKEN_SECRET is not set (APP_ENV=${appEnv})`);
}

/** The signing secret of the Resend webhook endpoint (`whsec_…`, from the Resend dashboard). */
export function resendWebhookSecret(env: NodeJS.ProcessEnv = process.env): string {
  const parsed = envSchema.parse({ RESEND_WEBHOOK_SECRET: env.RESEND_WEBHOOK_SECRET || undefined });
  if (!parsed.RESEND_WEBHOOK_SECRET) throw new NotConfiguredError("RESEND_WEBHOOK_SECRET is not set");
  return parsed.RESEND_WEBHOOK_SECRET;
}

export function emailSender(env: NodeJS.ProcessEnv = process.env, appEnv = currentAppEnv()): EmailSender {
  try {
    return emailSenderFor({ RESEND_API_KEY: env.RESEND_API_KEY }, appEnv);
  } catch (e) {
    // → 503 not_configured through http.ts, as for the other missing settings.
    if (e instanceof EmailNotConfiguredError) throw new NotConfiguredError(e.message);
    throw e;
  }
}

/** The EMAIL_QUEUE producer binding, or null outside a Worker that has one (then emails are sent inline). */
export function emailQueue(): EmailQueueProducer | null {
  return cloudflareBindings()?.EMAIL_QUEUE ?? null;
}

// One memory store per process (local runs only). Kept on globalThis because Next can load a module once per
// route bundle.
const globalPorts = globalThis as typeof globalThis & { __newsletterStore?: NewsletterStore };

function memoryStore(appEnv: AppEnv): NewsletterStore {
  if (appEnv !== "local") throw new NotConfiguredError(`the newsletter needs a database (APP_ENV=${appEnv})`);
  return (globalPorts.__newsletterStore ??= new MemoryNewsletterStore());
}

/** The sign-up limits (rate-limit.ts) on the shared limiter: `signup` per IP, `signupEmail` per address. */
const limiter: RateLimiter = {
  async hit(scope, key) {
    const decision = await checkRateLimit(scope === "ip" ? "signup" : "signupEmail", `${scope}:${key}`);
    return decision.success
      ? { allowed: true, retryAfterSeconds: 0 }
      : { allowed: false, retryAfterSeconds: decision.retryAfterSeconds ?? 60 };
  },
};

/** True when this request can reach a database. */
export function hasDatabase(): boolean {
  try {
    databaseUrl();
    return true;
  } catch {
    return false;
  }
}

/**
 * The subscriber store: Postgres over the request's handle when a database is configured, else in-memory, which
 * only APP_ENV=local accepts (NotConfiguredError → 503 elsewhere).
 */
export function newsletterStore(db?: () => Db, appEnv: AppEnv = currentAppEnv()): NewsletterStore {
  return db && hasDatabase()
    ? new PostgresNewsletterStore(db(), undefined, (email) => emailHash(email, hashSecret(appEnv)))
    : memoryStore(appEnv);
}

/** PRIVACY_HASH_SECRET (T-045); missing in staging or production → NotConfiguredError (503), as for the token secret. */
function hashSecret(appEnv: AppEnv): string {
  try {
    return privacyHashSecret(process.env, appEnv);
  } catch (e) {
    if (e instanceof PrivacyHashNotConfiguredError) throw new NotConfiguredError(e.message);
    throw e;
  }
}

export function newsletterDeps(href: string, db?: () => Db): NewsletterDeps {
  return {
    store: newsletterStore(db),
    limiter,
    captcha: turnstileFromEnv(),
    // Built on first use, so unsubscribing works even where no sender is configured.
    get sender() {
      return emailSender();
    },
    get queue() {
      return emailQueue();
    },
    secret: tokenSecret(),
    links: ({ confirm, unsubscribe }) => {
      const page = (p: string, token: string) => `${SITE_URL}${href}/${p}?token=${encodeURIComponent(token)}`;
      return {
        confirmUrl: page("confirm", confirm),
        unsubscribeUrl: page("unsubscribe", unsubscribe),
        oneClickUrl: `${SITE_URL}${API_BASE}/unsubscribe?token=${encodeURIComponent(unsubscribe)}`,
        archiveUrl: `${SITE_URL}${href}`,
      };
    },
  };
}

/**
 * T-041: a best-effort push of the subscribers this request just queued to Resend's contact list, right after the
 * request's own transaction. Without RESEND_API_KEY / RESEND_SEGMENT_ID, or without a database, it does nothing;
 * a failure is logged (no address) and left to the scheduled retry. Never throws: the request already succeeded.
 */
export async function pushNewsletterSync(db: () => Db, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const contacts = contactsFor({ RESEND_API_KEY: env.RESEND_API_KEY || undefined });
  const segments = segmentsFrom({
    RESEND_SEGMENT_ID: env.RESEND_SEGMENT_ID || undefined,
    RESEND_PRO_SEGMENT_ID: env.RESEND_PRO_SEGMENT_ID || undefined,
  });
  if (!contacts || !segments || !hasDatabase()) return;
  try {
    const report = await processNewsletterSync(db(), contacts, segments, { onlyFresh: true, limit: 3 });
    if (report.failed > 0) log.warn("newsletter sync push failed; queued for retry", { failed: report.failed });
  } catch (err) {
    log.error("newsletter sync push failed", { error: err instanceof Error ? err.name : "unknown" });
  }
}
