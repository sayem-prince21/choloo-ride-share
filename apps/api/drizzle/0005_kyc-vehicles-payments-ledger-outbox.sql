CREATE TYPE "public"."kyc_document_status" AS ENUM('submitted', 'accepted', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."kyc_document_type" AS ENUM('nid_front', 'nid_back', 'driving_license', 'vehicle_registration', 'tax_token', 'fitness_certificate', 'selfie');--> statement-breakpoint
CREATE TYPE "public"."kyc_status" AS ENUM('incomplete', 'pending_review', 'approved', 'rejected', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."ledger_account" AS ENUM('rider_fares', 'driver_earnings', 'driver_cash_held', 'driver_payouts', 'platform_commission', 'provider_clearing', 'platform_promotions');--> statement-breakpoint
CREATE TYPE "public"."ledger_direction" AS ENUM('debit', 'credit');--> statement-breakpoint
CREATE TYPE "public"."payment_method" AS ENUM('cash', 'bkash', 'nagad', 'card');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('pending', 'authorized', 'captured', 'failed', 'cancelled', 'refunded', 'partially_refunded');--> statement-breakpoint
CREATE TABLE "idempotency_keys" (
	"user_id" uuid NOT NULL,
	"key" varchar(100) NOT NULL,
	"scope" varchar(120) NOT NULL,
	"request_hash" varchar(64) NOT NULL,
	"response_status" smallint,
	"response_body" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "idempotency_keys_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
CREATE TABLE "kyc_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"driver_id" uuid NOT NULL,
	"vehicle_id" uuid,
	"type" "kyc_document_type" NOT NULL,
	"storage_key" text NOT NULL,
	"content_type" varchar(100) NOT NULL,
	"size_bytes" integer NOT NULL,
	"status" "kyc_document_status" DEFAULT 'submitted' NOT NULL,
	"rejection_reason" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ledger_entries" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"transaction_id" uuid NOT NULL,
	"account" "ledger_account" NOT NULL,
	"owner_id" uuid,
	"direction" "ledger_direction" NOT NULL,
	"amount_poisha" bigint NOT NULL,
	"trip_id" uuid,
	"payment_id" uuid,
	"memo" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_entries_amount_positive" CHECK ("ledger_entries"."amount_poisha" > 0)
);
--> statement-breakpoint
CREATE TABLE "outbox_events" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"topic" varchar(60) NOT NULL,
	"aggregate_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"payer_id" uuid NOT NULL,
	"method" "payment_method" NOT NULL,
	"provider" varchar(30) NOT NULL,
	"provider_ref" text,
	"amount_poisha" integer NOT NULL,
	"refunded_poisha" integer DEFAULT 0 NOT NULL,
	"status" "payment_status" DEFAULT 'pending' NOT NULL,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_amount_positive" CHECK ("payments"."amount_poisha" > 0),
	CONSTRAINT "payments_refund_within_amount" CHECK ("payments"."refunded_poisha" >= 0 AND "payments"."refunded_poisha" <= "payments"."amount_poisha")
);
--> statement-breakpoint
CREATE TABLE "trip_stops" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trip_id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"address" text NOT NULL,
	"point" geometry(point) NOT NULL,
	"arrived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "vehicles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"driver_id" uuid NOT NULL,
	"type" "vehicle_type" NOT NULL,
	"plate_number" text NOT NULL,
	"model" text,
	"color" text,
	"registration_number" text,
	"tax_token_expires_on" date,
	"fitness_expires_on" date,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DROP INDEX "trips_rider_id_idx";--> statement-breakpoint
DROP INDEX "trips_driver_id_idx";--> statement-breakpoint
DROP INDEX "trips_status_idx";--> statement-breakpoint
ALTER TABLE "drivers" ALTER COLUMN "license_number" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "drivers" ADD COLUMN "kyc_status" "kyc_status" DEFAULT 'incomplete' NOT NULL;--> statement-breakpoint
ALTER TABLE "drivers" ADD COLUMN "kyc_status_reason" text;--> statement-breakpoint
ALTER TABLE "drivers" ADD COLUMN "kyc_reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "drivers" ADD COLUMN "kyc_reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "payment_method" "payment_method" DEFAULT 'cash' NOT NULL;--> statement-breakpoint
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_documents" ADD CONSTRAINT "kyc_documents_driver_id_drivers_user_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_documents" ADD CONSTRAINT "kyc_documents_vehicle_id_vehicles_id_fk" FOREIGN KEY ("vehicle_id") REFERENCES "public"."vehicles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kyc_documents" ADD CONSTRAINT "kyc_documents_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_payment_id_payments_id_fk" FOREIGN KEY ("payment_id") REFERENCES "public"."payments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_payer_id_users_id_fk" FOREIGN KEY ("payer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_stops" ADD CONSTRAINT "trip_stops_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_driver_id_drivers_user_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idempotency_keys_expires_at_idx" ON "idempotency_keys" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "kyc_documents_driver_type_idx" ON "kyc_documents" USING btree ("driver_id","type","created_at");--> statement-breakpoint
CREATE INDEX "ledger_entries_transaction_idx" ON "ledger_entries" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "ledger_entries_owner_account_idx" ON "ledger_entries" USING btree ("owner_id","account","created_at");--> statement-breakpoint
CREATE INDEX "outbox_events_pending_idx" ON "outbox_events" USING btree ("available_at") WHERE "outbox_events"."published_at" IS NULL;--> statement-breakpoint
CREATE INDEX "payments_trip_id_idx" ON "payments" USING btree ("trip_id");--> statement-breakpoint
CREATE UNIQUE INDEX "payments_provider_ref_idx" ON "payments" USING btree ("provider","provider_ref") WHERE "payments"."provider_ref" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "trip_stops_trip_position_idx" ON "trip_stops" USING btree ("trip_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicles_plate_number_idx" ON "vehicles" USING btree ("plate_number");--> statement-breakpoint
CREATE UNIQUE INDEX "vehicles_one_active_per_driver_idx" ON "vehicles" USING btree ("driver_id") WHERE "vehicles"."is_active";--> statement-breakpoint
ALTER TABLE "drivers" ADD CONSTRAINT "drivers_kyc_reviewed_by_users_id_fk" FOREIGN KEY ("kyc_reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trips_rider_requested_idx" ON "trips" USING btree ("rider_id","requested_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "trips_driver_requested_idx" ON "trips" USING btree ("driver_id","requested_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "trips_status_vehicle_requested_idx" ON "trips" USING btree ("status","vehicle_type","requested_at" DESC NULLS LAST);--> statement-breakpoint
-- Move each driver's vehicle into "vehicles" and turn "approved_at" into a KYC status,
-- before the old columns are dropped below.
INSERT INTO "vehicles" ("driver_id", "type", "plate_number", "model", "color", "is_active", "created_at")
SELECT "user_id", "vehicle_type", "plate_number", "vehicle_model", "vehicle_color", true, "created_at"
FROM "drivers";--> statement-breakpoint
UPDATE "drivers"
SET "kyc_status" = CASE WHEN "approved_at" IS NOT NULL THEN 'approved'::"kyc_status" ELSE 'pending_review'::"kyc_status" END,
    "kyc_reviewed_at" = "approved_at";--> statement-breakpoint
ALTER TABLE "drivers" DROP COLUMN "vehicle_type";--> statement-breakpoint
ALTER TABLE "drivers" DROP COLUMN "plate_number";--> statement-breakpoint
ALTER TABLE "drivers" DROP COLUMN "vehicle_model";--> statement-breakpoint
ALTER TABLE "drivers" DROP COLUMN "vehicle_color";--> statement-breakpoint
ALTER TABLE "drivers" DROP COLUMN "approved_at";