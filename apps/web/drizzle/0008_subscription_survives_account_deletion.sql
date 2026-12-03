-- governance-allow: G-OPS-01 A2 re-adds this FK below as ON DELETE SET NULL so subscription records survive account deletion (privacy page: kept 8 years)
ALTER TABLE "subscription" DROP CONSTRAINT "subscription_user_id_user_id_fk";
--> statement-breakpoint
-- governance-allow: G-OPS-01 A2 relaxes NOT NULL (no data rewrite): a subscription of a deleted account keeps no user reference
ALTER TABLE "subscription" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;
