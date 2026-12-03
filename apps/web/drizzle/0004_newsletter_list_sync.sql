CREATE TYPE "public"."newsletter_audience" AS ENUM('all', 'pro');--> statement-breakpoint
CREATE TYPE "public"."newsletter_broadcast_status" AS ENUM('sending', 'sent', 'failed');--> statement-breakpoint
CREATE TABLE "newsletter_broadcast" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"issue_slug" text NOT NULL,
	"audience" "newsletter_audience" NOT NULL,
	"status" "newsletter_broadcast_status" DEFAULT 'sending' NOT NULL,
	"resend_broadcast_id" text,
	"recipients" integer,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "newsletter_sync" (
	"subscriber_id" uuid PRIMARY KEY NOT NULL,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text
);
--> statement-breakpoint
ALTER TABLE "newsletter_subscriber" ADD COLUMN "resend_contact_id" text;--> statement-breakpoint
ALTER TABLE "newsletter_sync" ADD CONSTRAINT "newsletter_sync_subscriber_id_newsletter_subscriber_id_fk" FOREIGN KEY ("subscriber_id") REFERENCES "public"."newsletter_subscriber"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "newsletter_broadcast_issue_audience_key" ON "newsletter_broadcast" USING btree ("issue_slug","audience");--> statement-breakpoint
CREATE INDEX "newsletter_sync_next_attempt_idx" ON "newsletter_sync" USING btree ("next_attempt_at");