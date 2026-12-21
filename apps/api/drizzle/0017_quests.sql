ALTER TYPE "public"."audit_action" ADD VALUE 'quest.created';--> statement-breakpoint
ALTER TYPE "public"."audit_action" ADD VALUE 'quest.deactivated';--> statement-breakpoint
CREATE TABLE "quest_progress" (
	"quest_id" uuid NOT NULL,
	"driver_id" uuid NOT NULL,
	"rides" integer DEFAULT 0 NOT NULL,
	"rewarded_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quest_progress_quest_id_driver_id_pk" PRIMARY KEY("quest_id","driver_id")
);
--> statement-breakpoint
CREATE TABLE "quests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title_bn" varchar(80) NOT NULL,
	"title_en" varchar(80) NOT NULL,
	"vehicle_types" "vehicle_type"[] DEFAULT '{}' NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"target_rides" integer NOT NULL,
	"reward_poisha" integer NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "quests_target_positive" CHECK ("quests"."target_rides" > 0),
	CONSTRAINT "quests_reward_positive" CHECK ("quests"."reward_poisha" > 0)
);
--> statement-breakpoint
ALTER TABLE "quest_progress" ADD CONSTRAINT "quest_progress_quest_id_quests_id_fk" FOREIGN KEY ("quest_id") REFERENCES "public"."quests"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quest_progress" ADD CONSTRAINT "quest_progress_driver_id_users_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "quests" ADD CONSTRAINT "quests_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "quests_window_idx" ON "quests" USING btree ("active","starts_at","ends_at");