CREATE TYPE "public"."refund_request_kind" AS ENUM('guarantee', 'withdrawal', 'other');--> statement-breakpoint
CREATE TYPE "public"."refund_request_status" AS ENUM('open', 'refunded', 'declined', 'closed');--> statement-breakpoint
ALTER TYPE "public"."consent_kind" ADD VALUE 'auto_renewal';--> statement-breakpoint
CREATE TABLE "refund_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid,
	"subscription_id" uuid,
	"kind" "refund_request_kind" NOT NULL,
	"note" text,
	"status" "refund_request_status" DEFAULT 'open' NOT NULL,
	"guarantee_eligible" boolean NOT NULL,
	"notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	CONSTRAINT "refund_request_note_check" CHECK ("refund_request"."note" is null or char_length("refund_request"."note") <= 500),
	CONSTRAINT "refund_request_closed_check" CHECK (("refund_request"."status" = 'open') = ("refund_request"."closed_at" is null))
);
--> statement-breakpoint
ALTER TABLE "refund_request" ADD CONSTRAINT "refund_request_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "refund_request" ADD CONSTRAINT "refund_request_subscription_id_subscription_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscription"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "refund_request_user_id_idx" ON "refund_request" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "refund_request_one_open_per_subscription" ON "refund_request" USING btree ("subscription_id") WHERE "refund_request"."status" = 'open';--> statement-breakpoint
CREATE INDEX "refund_request_closed_at_idx" ON "refund_request" USING btree ("closed_at") WHERE "refund_request"."closed_at" is not null;