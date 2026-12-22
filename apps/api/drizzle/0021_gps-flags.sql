CREATE TYPE "public"."gps_flag_kind" AS ENUM('mock_location', 'impossible_speed', 'outside_service_area', 'arrived_far', 'no_movement');--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'driver.gps_hold_released';--> statement-breakpoint
CREATE TABLE "gps_flags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"driver_id" uuid NOT NULL,
	"kind" "gps_flag_kind" NOT NULL,
	"trip_id" uuid,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "drivers" ADD COLUMN "gps_hold_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "gps_flags" ADD CONSTRAINT "gps_flags_driver_id_drivers_user_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gps_flags" ADD CONSTRAINT "gps_flags_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "gps_flags_driver_created_idx" ON "gps_flags" USING btree ("driver_id","created_at");--> statement-breakpoint
CREATE INDEX "gps_flags_created_idx" ON "gps_flags" USING btree ("created_at");