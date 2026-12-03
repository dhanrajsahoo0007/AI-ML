-- governance-allow: G-OPS-01 T-045 widens the check (re-added below) so an anonymised consent row keeps only subject_hash
ALTER TABLE "consent_log" DROP CONSTRAINT "consent_log_subject_check";--> statement-breakpoint
-- governance-allow: G-OPS-01 T-045 re-adds this FK below as ON DELETE SET NULL so the suppression record survives account deletion
ALTER TABLE "newsletter_subscriber" DROP CONSTRAINT "newsletter_subscriber_user_id_user_id_fk";
--> statement-breakpoint
-- governance-allow: G-OPS-01 T-045 re-adds this FK below as ON DELETE SET NULL so proof of consent survives account deletion
ALTER TABLE "consent_log" DROP CONSTRAINT "consent_log_user_id_user_id_fk";
--> statement-breakpoint
-- governance-allow: G-OPS-01 T-045 re-adds this FK below as ON DELETE SET NULL so the retention job never deletes consent rows
ALTER TABLE "consent_log" DROP CONSTRAINT "consent_log_subscriber_id_newsletter_subscriber_id_fk";
--> statement-breakpoint
-- governance-allow: G-OPS-01 T-045 relaxes NOT NULL (no data rewrite): an anonymised subscriber keeps email_hash instead
ALTER TABLE "newsletter_subscriber" ALTER COLUMN "email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "newsletter_subscriber" ADD COLUMN "email_hash" text;--> statement-breakpoint
ALTER TABLE "consent_log" ADD COLUMN "subject_hash" text;--> statement-breakpoint
ALTER TABLE "consent_log" ADD COLUMN "subject_deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "newsletter_subscriber" ADD CONSTRAINT "newsletter_subscriber_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_log" ADD CONSTRAINT "consent_log_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consent_log" ADD CONSTRAINT "consent_log_subscriber_id_newsletter_subscriber_id_fk" FOREIGN KEY ("subscriber_id") REFERENCES "public"."newsletter_subscriber"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "newsletter_subscriber_email_hash_idx" ON "newsletter_subscriber" USING btree ("email_hash") WHERE "newsletter_subscriber"."email_hash" is not null;--> statement-breakpoint
CREATE INDEX "consent_log_subject_deleted_at_idx" ON "consent_log" USING btree ("subject_deleted_at") WHERE "consent_log"."subject_deleted_at" is not null;--> statement-breakpoint
ALTER TABLE "newsletter_subscriber" ADD CONSTRAINT "newsletter_subscriber_identity_check" CHECK ("newsletter_subscriber"."email" is not null or "newsletter_subscriber"."email_hash" is not null);--> statement-breakpoint
ALTER TABLE "consent_log" ADD CONSTRAINT "consent_log_subject_check" CHECK ("consent_log"."user_id" is not null or "consent_log"."subscriber_id" is not null or "consent_log"."subject_hash" is not null);