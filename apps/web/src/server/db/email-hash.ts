import { z } from "zod";
import { readAppEnv, type AppEnv } from "./config";

// The keyed hash that replaces an address when an account is deleted (T-045): consent records and the newsletter
// suppression record keep `h1:<hex HMAC-SHA256(PRIVACY_HASH_SECRET, normalised email)>` instead of the email, so a
// returning address is still recognised and proof of consent remains, but the stored value says nothing about the
// person without the secret. No `server-only`: the newsletter store (also loaded by scripts) uses it.
//
// PRIVACY_HASH_SECRET has no previous-key slot: rotating it makes every stored hash unmatchable (returning addresses
// would no longer be recognised as suppressed). Don't rotate it unless it leaked. A fixed dev secret is allowed for
// APP_ENV local, test and preview (per-PR previews and the CI e2e jobs run against throwaway databases); staging and
// production refuse to start a deletion or a sign-up without the real secret.

const DEV_SECRET = "local-dev-only-privacy-hash-secret-0000000000";

export class PrivacyHashNotConfiguredError extends Error {
  override name = "PrivacyHashNotConfiguredError";
}

const secretSchema = z.string().min(32, "PRIVACY_HASH_SECRET must be at least 32 characters");

export function privacyHashSecret(
  env: Record<string, string | undefined> = process.env,
  appEnv: AppEnv = readAppEnv()
): string {
  const value = env.PRIVACY_HASH_SECRET;
  if (value) return secretSchema.parse(value);
  if (appEnv === "local" || appEnv === "test" || appEnv === "preview") return DEV_SECRET;
  throw new PrivacyHashNotConfiguredError(`PRIVACY_HASH_SECRET is not set (APP_ENV=${appEnv})`);
}

const keys = new Map<string, Promise<CryptoKey>>();

function keyFor(secret: string): Promise<CryptoKey> {
  let key = keys.get(secret);
  if (!key) {
    key = crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
      "sign",
    ]);
    keys.set(secret, key);
  }
  return key;
}

/** `h1:` + hex HMAC-SHA256 of the trimmed, lower-cased address. */
export async function emailHash(email: string, secret: string): Promise<string> {
  const mac = await crypto.subtle.sign(
    "HMAC",
    await keyFor(secret),
    new TextEncoder().encode(email.trim().toLowerCase())
  );
  return `h1:${Buffer.from(mac).toString("hex")}`;
}
