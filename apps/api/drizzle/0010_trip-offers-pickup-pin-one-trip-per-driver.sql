CREATE TYPE "public"."offer_response" AS ENUM('accepted', 'rejected', 'expired', 'withdrawn');--> statement-breakpoint
CREATE TABLE "trip_offers" (
	"trip_id" uuid NOT NULL,
	"driver_id" uuid NOT NULL,
	"distance_meters" integer NOT NULL,
	"offered_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"response" "offer_response",
	"responded_at" timestamp with time zone,
	CONSTRAINT "trip_offers_trip_id_driver_id_pk" PRIMARY KEY("trip_id","driver_id")
);
--> statement-breakpoint
ALTER TABLE "trips" ADD COLUMN "pickup_pin" varchar(4);--> statement-breakpoint
ALTER TABLE "trip_offers" ADD CONSTRAINT "trip_offers_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_offers" ADD CONSTRAINT "trip_offers_driver_id_users_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "trip_offers_driver_offered_idx" ON "trip_offers" USING btree ("driver_id","offered_at");--> statement-breakpoint
CREATE INDEX "trip_offers_open_idx" ON "trip_offers" USING btree ("expires_at") WHERE "trip_offers"."response" IS NULL;--> statement-breakpoint
-- Old data may hold a driver on two trips at once; keep the newest, cancel the rest
-- (same rule 0007 used for riders) so the index below can be built.
UPDATE "trips" SET "status" = 'cancelled', "cancelled_at" = now()
WHERE "id" IN (
  SELECT "id" FROM (
    SELECT "id", row_number() OVER (PARTITION BY "driver_id" ORDER BY "requested_at" DESC) AS rn
    FROM "trips" WHERE "driver_id" IS NOT NULL AND "status" IN ('accepted', 'driver_arrived', 'in_progress')
  ) ranked WHERE rn > 1
);--> statement-breakpoint
CREATE UNIQUE INDEX "trips_one_active_per_driver_idx" ON "trips" USING btree ("driver_id") WHERE "trips"."status" IN ('accepted', 'driver_arrived', 'in_progress');