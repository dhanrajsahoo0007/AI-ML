import { and, eq } from "drizzle-orm";
import { legalRef } from "../../config/legal-versions";
import type { Db } from "./client";
import { consentLog } from "./schema";

// Versions of the consent texts users agree to. Bump a version when its wording changes; the new version is
// recorded the next time the user agrees. Kept here (not in features/) so the seed script can use it too. A text
// that refers to a legal page carries that page's version (config/legal-versions.ts, governance review B5), e.g.
// `signup-terms-2026-12/terms-2026-12-draft-2`, so a new page version is a new consent version by itself.
export const CONSENT_VERSIONS = {
  /** "I'm 18 or older, or my parent or guardian has given permission" on /sign-in (plan §8.3). */
  age_confirmation: "age-2026-11",
  /**
   * T-047: "By continuing, you agree to our Terms of Service and confirm you've read our Privacy Policy" next to
   * the Continue button on /sign-in (features/auth/sign-in-form.client.tsx), logged as kind `terms` when the
   * account is created. Bump the first part when that sentence changes; the Terms version comes from
   * config/legal-versions.ts.
   */
  signup_terms: `signup-terms-2026-12/${legalRef("terms")}`,
  /** T-047: the same sentence, logged as kind `privacy` for the Privacy Policy (with its version). */
  signup_privacy: `signup-privacy-2026-12/${legalRef("privacy")}`,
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
