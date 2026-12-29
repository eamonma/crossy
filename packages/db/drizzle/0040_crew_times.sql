-- Expand-only (DESIGN.md section 9, single writer: API; section 11 expand/contract; D43). When somebody was
-- in a crew: a row for each time, written as they leave it or are removed.
--
-- The time a person is in now stays where it is, on their `crew_members` row, which goes as it always did
-- when they leave. So there is nothing to fill in for the people in crews today, and nothing to say of
-- anyone who left before this. All of a crew's rows go when its last person leaves, and all of a person's
-- with their account.
--
-- Only `crossy_api` has any grant, as on the tables of 0022. It writes a row and deletes by crew or by
-- person, for which it has to read those two columns. It has no grant to read the dates, so no route can
-- tell anybody one.
--
-- INV-6: two ids and two times. Nothing here is letter-shaped.
--
-- This is additive: a new table, its two foreign keys, an index, a check, the API's grants and RLS. Code
-- from before this does not know of it, and somebody who leaves by way of that code leaves no row.
CREATE TABLE IF NOT EXISTS "crew_times" (
	"crew_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"joined_at" timestamp with time zone NOT NULL,
	"left_at" timestamp with time zone NOT NULL,
	CONSTRAINT "crew_times_crew_id_user_id_joined_at_pk" PRIMARY KEY("crew_id","user_id","joined_at"),
	CONSTRAINT "crew_times_left_after_joined" CHECK ("crew_times"."left_at" >= "crew_times"."joined_at")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_times" ADD CONSTRAINT "crew_times_crew_id_crews_crew_id_fk" FOREIGN KEY ("crew_id") REFERENCES "public"."crews"("crew_id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "crew_times" ADD CONSTRAINT "crew_times_user_id_users_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("user_id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "crew_times_user_id_idx" ON "crew_times" USING btree ("user_id");--> statement-breakpoint
GRANT SELECT ("crew_id", "user_id"), INSERT, DELETE ON "crew_times" TO "crossy_api";--> statement-breakpoint
ALTER TABLE "crew_times" ENABLE ROW LEVEL SECURITY;
