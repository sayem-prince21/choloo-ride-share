-- If a rider somehow has more than one unfinished trip, keep the newest and cancel the rest,
-- so the unique index below can be created.
UPDATE "trips" SET "status" = 'cancelled', "cancelled_at" = now()
WHERE "id" IN (
  SELECT "id" FROM (
    SELECT "id", row_number() OVER (PARTITION BY "rider_id" ORDER BY "requested_at" DESC) AS rn
    FROM "trips" WHERE "status" IN ('requested', 'accepted', 'driver_arrived', 'in_progress')
  ) ranked WHERE rn > 1
);--> statement-breakpoint
CREATE UNIQUE INDEX "trips_one_active_per_rider_idx" ON "trips" USING btree ("rider_id") WHERE "trips"."status" IN ('requested', 'accepted', 'driver_arrived', 'in_progress');