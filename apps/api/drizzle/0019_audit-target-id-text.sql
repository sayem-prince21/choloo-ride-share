ALTER TYPE "public"."audit_action" ADD VALUE 'job.retried';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'job.discarded';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'outbox.retried';--> statement-breakpoint
ALTER TABLE "audit_log" ALTER COLUMN "target_id" SET DATA TYPE varchar(64);