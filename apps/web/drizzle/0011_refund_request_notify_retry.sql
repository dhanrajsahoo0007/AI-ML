ALTER TABLE "refund_request" ADD COLUMN "notify_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "refund_request" ADD COLUMN "notify_attempted_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "refund_request_unnotified_idx" ON "refund_request" USING btree ("created_at") WHERE "refund_request"."notified_at" is null and "refund_request"."status" = 'open';