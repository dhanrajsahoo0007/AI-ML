import type { Issue } from "../source";

// Pure rules for sending an issue (used by send-issue.tsx, run from .github/workflows/newsletter-send.yml).

export type SendMode = "test" | "broadcast";

/** Resend replaces this in broadcasts with the recipient's unsubscribe link (and adds the RFC 8058 headers). */
export const RESEND_UNSUBSCRIBE_PLACEHOLDER = "{{{RESEND_UNSUBSCRIBE_URL}}}";

/** Why an issue can't be sent in this mode, or null when it can. */
export function sendBlocker(issue: Pick<Issue, "status" | "slug">, mode: SendMode): string | null {
  if (issue.status === "sent") return `${issue.slug} is already sent (status: sent); refusing to send it twice`;
  if (mode === "broadcast" && issue.status !== "scheduled") {
    return `${issue.slug} has status ${issue.status}; set status: scheduled (with sendAt) in a reviewed PR before the real send`;
  }
  return null;
}

/** Business details the footer of every marketing email must show (the sender's name and postal address). */
export const EMAIL_IDENTITY_KEYS = ["SELLER_LEGAL_NAME", "SELLER_ADDRESS", "SELLER_CITY_STATE"] as const;

/**
 * Why the real send can't go out with the current business details, or null when it can. `todoKeys` is
 * `todoBusinessKeys()` from src/config/business.ts. A test send is allowed: it only reaches the founder.
 */
export function identityBlocker(todoKeys: readonly string[], mode: SendMode): string | null {
  if (mode !== "broadcast") return null;
  const missing = EMAIL_IDENTITY_KEYS.filter((key) => todoKeys.includes(key));
  if (missing.length === 0) return null;
  return `the email footer would show placeholder business details (${missing.join(", ")}): fill them in src/config/business.ts first`;
}

export const testSubject = (issue: Pick<Issue, "title">) => `[TEST] ${issue.title}`;

export function broadcastName(issue: Pick<Issue, "slug">, now = new Date()) {
  return `${issue.slug} (${now.toISOString().slice(0, 16)}Z)`;
}
