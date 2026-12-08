-- Reverts 0005_rate_sets.sql. The tables that reference rate_sets go first, then rate_sets (its
-- exclusion constraint goes with it), then the enum types the columns use.
-- Destructive: the whole rate reference is lost. In production, prefer a corrective migration
-- (packages/db/README.md).
DROP TABLE "rates";
--> statement-breakpoint
DROP TABLE "constants";
--> statement-breakpoint
DROP TABLE "pas_neutral_grid";
--> statement-breakpoint
DROP TABLE "rate_sets";
--> statement-breakpoint
DROP TYPE "public"."rate_condition";
--> statement-breakpoint
DROP TYPE "public"."rate_base_kind";
--> statement-breakpoint
DROP TYPE "public"."pas_zone";
--> statement-breakpoint
DROP TYPE "public"."constant_unit";
