import { sql } from "drizzle-orm";
import { char, check, index, integer, pgEnum, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { user } from "./auth";
import { createdAt, id, tz } from "./columns";

// Newsletter (plan §15.2). Stream P owns the behaviour (`NewsletterStore` port in features/newsletter); these
// are only the tables. Subscribing doesn't need an account: `user_id` is set when a signed-in user subscribes.
// T-045: deleting the account no longer deletes the row: features/account/data.ts unsubscribes it, replaces the
// address with `email_hash` (HMAC, server/db/email-hash.ts) and the FK sets `user_id` to NULL, so the suppression
// record and the consent history survive without the identity.

export const newsletterStatus = pgEnum("newsletter_status", [
  "pending",
  "active",
  "unsubscribed",
  "bounced",
  "complained",
]);
export const newsletterEventType = pgEnum("newsletter_event_type", [
  "delivered",
  "opened",
  "clicked",
  "bounced",
  "complained",
]);

export const newsletterSubscriber = pgTable(
  "newsletter_subscriber",
  {
    id: id(),
    /** NULL once anonymised (account deleted); `email_hash` then identifies a returning address. */
    email: text("email"),
    emailHash: text("email_hash"),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    status: newsletterStatus("status").notNull().default("pending"),
    source: text("source"),
    country: char("country", { length: 2 }),
    createdAt: createdAt(),
    confirmedAt: tz("confirmed_at"),
    unsubscribedAt: tz("unsubscribed_at"),
    // Double opt-in emails sent to this address (security review H2): the last one, and how many in the run that
    // ended with it (reset when the last one is over 24 hours old). The store refuses to send more often.
    confirmationSentAt: tz("confirmation_sent_at"),
    confirmationCount: integer("confirmation_count").notNull().default(0),
    // T-041: the Resend contact this subscriber was pushed to (features/newsletter/list-sync.ts), so later changes
    // and the erasure on account deletion address it by id, not by email.
    resendContactId: text("resend_contact_id"),
  },
  (t) => [
    uniqueIndex("newsletter_subscriber_email_key").on(t.email),
    index("newsletter_subscriber_user_id_idx").on(t.userId),
    index("newsletter_subscriber_email_hash_idx")
      .on(t.emailHash)
      .where(sql`${t.emailHash} is not null`),
    check("newsletter_subscriber_email_lower_check", sql`${t.email} = lower(${t.email})`),
    check("newsletter_subscriber_identity_check", sql`${t.email} is not null or ${t.emailHash} is not null`),
  ]
);

export const newsletterEvent = pgTable(
  "newsletter_event",
  {
    id: id(),
    subscriberId: uuid("subscriber_id")
      .notNull()
      .references(() => newsletterSubscriber.id, { onDelete: "cascade" }),
    issueSlug: text("issue_slug").notNull(),
    type: newsletterEventType("type").notNull(),
    at: tz("at").notNull().defaultNow(),
  },
  (t) => [
    index("newsletter_event_subscriber_id_idx").on(t.subscriberId),
    index("newsletter_event_issue_idx").on(t.issueSlug, t.type),
  ]
);

// T-041: subscribers whose state still has to reach the Resend contact list (features/newsletter/list-sync.ts).
// A row is written in the same transaction as the status change (confirm, unsubscribe, bounce, complaint) and
// deleted once the contact matches; a failed push keeps the row with its error and a backoff. It holds no address:
// the push reads the subscriber's current state.
export const newsletterSync = pgTable(
  "newsletter_sync",
  {
    subscriberId: uuid("subscriber_id")
      .primaryKey()
      .references(() => newsletterSubscriber.id, { onDelete: "cascade" }),
    queuedAt: tz("queued_at").notNull().defaultNow(),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: tz("next_attempt_at").notNull().defaultNow(),
    lastError: text("last_error"),
  },
  (t) => [index("newsletter_sync_next_attempt_idx").on(t.nextAttemptAt)]
);

export const newsletterAudience = pgEnum("newsletter_audience", ["all", "pro"]);
export const newsletterBroadcastStatus = pgEnum("newsletter_broadcast_status", ["sending", "sent", "failed"]);

// T-041: one row per issue and audience, written before the broadcast is created at Resend
// (features/newsletter/send/send-issue.ts), so the same issue can't go to the same audience twice. `failed` is
// only set when Resend refused before anything was sent; such a row may be claimed again.
export const newsletterBroadcast = pgTable(
  "newsletter_broadcast",
  {
    id: id(),
    issueSlug: text("issue_slug").notNull(),
    audience: newsletterAudience("audience").notNull(),
    status: newsletterBroadcastStatus("status").notNull().default("sending"),
    resendBroadcastId: text("resend_broadcast_id"),
    recipients: integer("recipients"),
    error: text("error"),
    createdAt: createdAt(),
    sentAt: tz("sent_at"),
  },
  (t) => [uniqueIndex("newsletter_broadcast_issue_audience_key").on(t.issueSlug, t.audience)]
);
