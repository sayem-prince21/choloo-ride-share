-- Monthly range partitions for the two fastest-growing append-only logs. Old months can
-- later be detached and archived in one cheap step, and queries by time touch only the
-- months they need. Written by hand: drizzle-kit can't convert a table to partitioned.
--
-- ensure_monthly_partitions(parent, months_ahead) creates <parent>_yYYYYmMM for this month
-- and the next `months_ahead`. It is called here and by the daily maintenance job. If the
-- DEFAULT partition already holds rows for a month (maintenance stopped for months), that
-- month is skipped rather than moving append-only rows; the admin System page warns.
CREATE OR REPLACE FUNCTION ensure_monthly_partitions(parent text, months_ahead int, from_month date DEFAULT NULL)
RETURNS int AS $$
DECLARE
  month date := coalesce(from_month, date_trunc('month', now() AT TIME ZONE 'UTC')::date);
  last_month date := (date_trunc('month', now() AT TIME ZONE 'UTC') + make_interval(months => months_ahead))::date;
  part text;
  created int := 0;
  stray boolean;
BEGIN
  -- Several workers may run this at the same moment: one at a time per table.
  PERFORM pg_advisory_xact_lock(hashtext('ensure_monthly_partitions:' || parent));
  WHILE month <= last_month LOOP
    part := format('%s_y%sm%s', parent, to_char(month, 'YYYY'), to_char(month, 'MM'));
    IF to_regclass(part) IS NULL THEN
      EXECUTE format('SELECT EXISTS (SELECT 1 FROM %I WHERE created_at >= %L AND created_at < %L)',
        parent || '_default', month, (month + interval '1 month')::date) INTO stray;
      IF stray THEN
        RAISE NOTICE 'Skipping %: its rows are already in %_default', part, parent;
      ELSE
        EXECUTE format('CREATE TABLE IF NOT EXISTS %I PARTITION OF %I FOR VALUES FROM (%L) TO (%L)',
          part, parent, month, (month + interval '1 month')::date);
        created := created + 1;
      END IF;
    END IF;
    month := (month + interval '1 month')::date;
  END LOOP;
  RETURN created;
END;
$$ LANGUAGE plpgsql;--> statement-breakpoint

-- trip_events ------------------------------------------------------------------------
ALTER TABLE "trip_events" RENAME TO "trip_events_old";--> statement-breakpoint
ALTER TABLE "trip_events_old" RENAME CONSTRAINT "trip_events_pkey" TO "trip_events_old_pkey";--> statement-breakpoint
ALTER INDEX "trip_events_trip_id_idx" RENAME TO "trip_events_old_trip_id_idx";--> statement-breakpoint
CREATE TABLE "trip_events" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "trip_id" uuid NOT NULL,
  "from_status" "trip_status",
  "to_status" "trip_status" NOT NULL,
  "actor_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "trip_events_id_created_at_pk" PRIMARY KEY ("id", "created_at")
) PARTITION BY RANGE ("created_at");--> statement-breakpoint
CREATE TABLE "trip_events_default" PARTITION OF "trip_events" DEFAULT;--> statement-breakpoint
SELECT ensure_monthly_partitions('trip_events', 3,
  (SELECT date_trunc('month', min(created_at) AT TIME ZONE 'UTC')::date FROM "trip_events_old"));--> statement-breakpoint
INSERT INTO "trip_events" SELECT "id", "trip_id", "from_status", "to_status", "actor_id", "created_at" FROM "trip_events_old";--> statement-breakpoint
DROP TABLE "trip_events_old";--> statement-breakpoint
CREATE INDEX "trip_events_trip_id_idx" ON "trip_events" USING btree ("trip_id");--> statement-breakpoint
ALTER TABLE "trip_events" ADD CONSTRAINT "trip_events_trip_id_trips_id_fk" FOREIGN KEY ("trip_id") REFERENCES "public"."trips"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trip_events" ADD CONSTRAINT "trip_events_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint

-- audit_log --------------------------------------------------------------------------
ALTER TABLE "audit_log" RENAME TO "audit_log_old";--> statement-breakpoint
ALTER TABLE "audit_log_old" RENAME CONSTRAINT "audit_log_pkey" TO "audit_log_old_pkey";--> statement-breakpoint
ALTER INDEX "audit_log_created_at_idx" RENAME TO "audit_log_old_created_at_idx";--> statement-breakpoint
CREATE TABLE "audit_log" (
  "id" uuid DEFAULT gen_random_uuid() NOT NULL,
  "actor_id" uuid NOT NULL,
  "action" "audit_action" NOT NULL,
  "target_type" varchar(20) NOT NULL,
  "target_id" varchar(64) NOT NULL,
  "details" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "audit_log_id_created_at_pk" PRIMARY KEY ("id", "created_at")
) PARTITION BY RANGE ("created_at");--> statement-breakpoint
CREATE TABLE "audit_log_default" PARTITION OF "audit_log" DEFAULT;--> statement-breakpoint
SELECT ensure_monthly_partitions('audit_log', 3,
  (SELECT date_trunc('month', min(created_at) AT TIME ZONE 'UTC')::date FROM "audit_log_old"));--> statement-breakpoint
INSERT INTO "audit_log" SELECT "id", "actor_id", "action", "target_type", "target_id", "details", "created_at" FROM "audit_log_old";--> statement-breakpoint
DROP TABLE "audit_log_old";--> statement-breakpoint
CREATE INDEX "audit_log_created_at_idx" ON "audit_log" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Still append-only: the row trigger on the parent applies to every partition.
CREATE TRIGGER audit_log_append_only
  BEFORE UPDATE OR DELETE ON "audit_log"
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
