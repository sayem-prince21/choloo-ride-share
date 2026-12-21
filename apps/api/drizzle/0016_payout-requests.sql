CREATE TYPE "public"."payout_status" AS ENUM('requested', 'paid', 'rejected');--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'payout.paid';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'payout.rejected';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'deposit.recorded';--> statement-breakpoint
CREATE TABLE "payout_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"driver_id" uuid NOT NULL,
	"amount_poisha" integer NOT NULL,
	"bkash_number" varchar(11) NOT NULL,
	"status" "payout_status" DEFAULT 'requested' NOT NULL,
	"reference" varchar(40),
	"note" text,
	"decided_by" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payout_requests_amount_positive" CHECK ("payout_requests"."amount_poisha" > 0)
);
--> statement-breakpoint
ALTER TABLE "payout_requests" ADD CONSTRAINT "payout_requests_driver_id_users_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payout_requests" ADD CONSTRAINT "payout_requests_decided_by_users_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "payout_requests_one_open_idx" ON "payout_requests" USING btree ("driver_id") WHERE "payout_requests"."status" = 'requested';