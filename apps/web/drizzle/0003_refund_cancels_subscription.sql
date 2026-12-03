ALTER TABLE "subscription" ADD COLUMN "access_revoked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "provider_cancel_requested_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "provider_cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "provider_cancel_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "provider_cancel_attempted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "provider_cancel_error" text;--> statement-breakpoint
CREATE INDEX "subscription_provider_cancel_pending_idx" ON "subscription" USING btree ("provider_cancel_requested_at") WHERE "subscription"."provider_cancel_requested_at" is not null and "subscription"."provider_cancelled_at" is null;