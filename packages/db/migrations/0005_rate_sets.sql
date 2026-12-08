CREATE TYPE "public"."constant_unit" AS ENUM('cents', 'rate', 'factor');--> statement-breakpoint
CREATE TYPE "public"."pas_zone" AS ENUM('guadeloupe_martinique_reunion', 'guyane_mayotte', 'mainland');--> statement-breakpoint
CREATE TYPE "public"."rate_base_kind" AS ENUM('brut', 'T1', 'T2', 'csg_base', 'total');--> statement-breakpoint
CREATE TYPE "public"."rate_condition" AS ENUM('always', 'cadre', 'non_cadre', 'above_pmss');--> statement-breakpoint
CREATE TABLE "constants" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rate_set_id" uuid NOT NULL,
	"code" text NOT NULL,
	"unit" "constant_unit" NOT NULL,
	"value_cents" bigint,
	"value_decimal" numeric(20, 4),
	CONSTRAINT "constants_rate_set_id_code_unique" UNIQUE("rate_set_id","code"),
	CONSTRAINT "constants_code_snake_case" CHECK ("constants"."code" ~ '^[a-z][a-z0-9]*(_[a-zA-Z0-9]+)*$'),
	CONSTRAINT "constants_value_matches_unit" CHECK (("constants"."unit" = 'cents') = ("constants"."value_cents" is not null) and ("constants"."unit" = 'cents') = ("constants"."value_decimal" is null)),
	CONSTRAINT "constants_value_cents_range" CHECK ("constants"."value_cents" between 0 and 9007199254740991),
	CONSTRAINT "constants_value_decimal_not_negative" CHECK ("constants"."value_decimal" >= 0 and "constants"."value_decimal" <> 'NaN'),
	CONSTRAINT "constants_rate_range" CHECK ("constants"."unit" <> 'rate' or "constants"."value_decimal" <= 100)
);
--> statement-breakpoint
CREATE TABLE "pas_neutral_grid" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rate_set_id" uuid NOT NULL,
	"zone" "pas_zone" NOT NULL,
	"lower_bound_cents" bigint NOT NULL,
	"upper_bound_cents" bigint,
	"rate" numeric(7, 4) NOT NULL,
	CONSTRAINT "pas_neutral_grid_rate_set_id_zone_lower_bound_unique" UNIQUE("rate_set_id","zone","lower_bound_cents"),
	CONSTRAINT "pas_neutral_grid_lower_bound_range" CHECK ("pas_neutral_grid"."lower_bound_cents" between 0 and 9007199254740991),
	CONSTRAINT "pas_neutral_grid_upper_above_lower" CHECK ("pas_neutral_grid"."upper_bound_cents" > "pas_neutral_grid"."lower_bound_cents" and "pas_neutral_grid"."upper_bound_cents" <= 9007199254740991),
	CONSTRAINT "pas_neutral_grid_rate_range" CHECK ("pas_neutral_grid"."rate" between 0 and 100 and "pas_neutral_grid"."rate" <> 'NaN')
);
--> statement-breakpoint
CREATE TABLE "rate_sets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"label" text NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date NOT NULL,
	CONSTRAINT "rate_sets_label_not_blank" CHECK ("rate_sets"."label" ~ '[^[:space:]]'),
	CONSTRAINT "rate_sets_valid_to_after_valid_from" CHECK ("rate_sets"."valid_to" >= "rate_sets"."valid_from")
);
--> statement-breakpoint
CREATE TABLE "rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rate_set_id" uuid NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	"base_kind" "rate_base_kind" NOT NULL,
	"employee_rate" numeric(7, 4) DEFAULT '0' NOT NULL,
	"employer_rate" numeric(7, 4) DEFAULT '0' NOT NULL,
	"ceiling_multiplier" numeric(7, 4),
	"condition" "rate_condition" DEFAULT 'always' NOT NULL,
	CONSTRAINT "rates_rate_set_id_code_unique" UNIQUE("rate_set_id","code"),
	CONSTRAINT "rates_code_snake_case" CHECK ("rates"."code" ~ '^[a-z][a-z0-9]*(_[a-zA-Z0-9]+)*$'),
	CONSTRAINT "rates_label_not_blank" CHECK ("rates"."label" ~ '[^[:space:]]'),
	CONSTRAINT "rates_employee_rate_range" CHECK ("rates"."employee_rate" between 0 and 100 and "rates"."employee_rate" <> 'NaN'),
	CONSTRAINT "rates_employer_rate_range" CHECK ("rates"."employer_rate" between 0 and 100 and "rates"."employer_rate" <> 'NaN'),
	CONSTRAINT "rates_ceiling_multiplier_positive" CHECK ("rates"."ceiling_multiplier" > 0 and "rates"."ceiling_multiplier" <> 'NaN')
);
--> statement-breakpoint
ALTER TABLE "constants" ADD CONSTRAINT "constants_rate_set_id_rate_sets_id_fk" FOREIGN KEY ("rate_set_id") REFERENCES "public"."rate_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pas_neutral_grid" ADD CONSTRAINT "pas_neutral_grid_rate_set_id_rate_sets_id_fk" FOREIGN KEY ("rate_set_id") REFERENCES "public"."rate_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rates" ADD CONSTRAINT "rates_rate_set_id_rate_sets_id_fk" FOREIGN KEY ("rate_set_id") REFERENCES "public"."rate_sets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- Written by hand: Drizzle cannot declare an exclusion constraint (src/schema/rate-set.ts). Two
-- rate sets never share a day; valid_to is included. No extension needed: Postgres and PGlite.
ALTER TABLE "rate_sets" ADD CONSTRAINT "rate_sets_no_overlap" EXCLUDE USING gist (daterange("valid_from", "valid_to", '[]') WITH &&);
