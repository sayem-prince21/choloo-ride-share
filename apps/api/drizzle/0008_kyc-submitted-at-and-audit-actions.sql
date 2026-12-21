ALTER TYPE "public"."audit_action" ADD VALUE 'driver.approved';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'driver.rejected';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'driver.suspended';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'driver.reinstated';--> statement-breakpoint
ALTER TABLE "drivers" ADD COLUMN "kyc_submitted_at" timestamp with time zone;