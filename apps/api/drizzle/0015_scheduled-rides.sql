CREATE TYPE "public"."scheduled_ride_status" AS ENUM('scheduled', 'dispatched', 'cancelled', 'failed');--> statement-breakpoint
CREATE TABLE "scheduled_rides" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rider_id" uuid NOT NULL,
	"request" jsonb NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"estimated_fare_poisha" integer NOT NULL,
	"status" "scheduled_ride_status" DEFAULT 'scheduled' NOT NULL,
	"trip_id" uuid,
	"failure_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "scheduled_ride_id" uuid;--> statement-breakpoint
ALTER TABLE "scheduled_rides" ADD CONSTRAINT "scheduled_rides_rider_id_users_id_fk" FOREIGN KEY ("rider_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_rides" ADD CONSTRAINT "scheduled_rides_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scheduled_rides_rider_idx" ON "scheduled_rides" USING btree ("rider_id","status","scheduled_for");--> statement-breakpoint
ALTER TABLE "trips" ADD CONSTRAINT "trips_scheduled_ride_id_unique" UNIQUE("scheduled_ride_id");