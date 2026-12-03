import { and, eq } from "drizzle-orm";
import type { Db } from "./client";
import { consentLog } from "./schema";

// Versions of the consent texts users agree to. Bump a version when its wording changes; the new version is
// recorded the next time the user agrees. Kept here (not in features/) so the seed script can use it too.
export const CONSENT_VERSIONS = {
  /** "I'm 18 or older, or my parent or guardian has given permission" on /sign-in (plan §8.3). */
  age_confirmation: "age-2026-11",
  /**
   * T-047: "By continuing, you agree to our Terms of Service and confirm you've read our Privacy Policy" next to
   * the Continue button on /sign-in (features/auth/sign-in-form.client.tsx), logged as kind `terms` when the
   * account is created. Bump it when that sentence or
   * the Terms version it points to (governance/legal-versions.yaml) changes materially.
   */
  signup_terms: "signup-terms-2026-12",
  /** T-047: the same sentence, logged as kind `privacy` for the Privacy Policy. */
  signup_privacy: "signup-privacy-2026-12",
} as const;

type ConsentKind = (typeof consentLog.$inferInsert)["kind"];

/** Records the user's consent once per (kind, text version). */
export async function recordConsentOnce(
  db: Db,
  input: { userId: string; kind: ConsentKind; textVersion: string; country: string | null }
): Promise<void> {
  const [existing] = await db
    .select({ id: consentLog.id })
    .from(consentLog)
    .where(
      and(
        eq(consentLog.userId, input.userId),
        eq(consentLog.kind, input.kind),
        eq(consentLog.textVersion, input.textVersion)
      )
    )
    .limit(1);
  if (existing) return;
  await db.insert(consentLog).values(input);
}
