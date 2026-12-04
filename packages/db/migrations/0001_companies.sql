CREATE TABLE "companies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"legal_name" text NOT NULL,
	"siret" text,
	"ape_code" text,
	"address_line1" text,
	"address_line2" text,
	"postal_code" text,
	"city" text,
	"idcc" text,
	"at_mp_rate" numeric(7, 4),
	"headcount_override" integer,
	"first_payroll_date" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "companies_siret_unique" UNIQUE("siret"),
	CONSTRAINT "companies_legal_name_not_blank" CHECK ("companies"."legal_name" ~ '[^[:space:]]'),
	CONSTRAINT "companies_siret_format" CHECK ("companies"."siret" ~ '^[0-9]{14}$'),
	CONSTRAINT "companies_ape_code_format" CHECK ("companies"."ape_code" ~ '^[0-9]{4}[A-Z]$'),
	CONSTRAINT "companies_postal_code_format" CHECK ("companies"."postal_code" ~ '^[0-9]{5}$'),
	CONSTRAINT "companies_idcc_format" CHECK ("companies"."idcc" ~ '^[0-9]{4}$'),
	CONSTRAINT "companies_at_mp_rate_range" CHECK ("companies"."at_mp_rate" between 0 and 100),
	CONSTRAINT "companies_headcount_override_positive" CHECK ("companies"."headcount_override" >= 0)
);
--> statement-breakpoint
CREATE TABLE "company_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"changed_by" uuid,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"previous" jsonb NOT NULL
);
--> statement-breakpoint
-- Hand-edited after generation: users that already exist get a company of their own (one
-- user, one company in the MVP), named after the user, its email, or "Entreprise" when both
-- are blank, before company_id becomes required.
ALTER TABLE "users" ADD COLUMN "company_id" uuid;--> statement-breakpoint
UPDATE "users" SET "company_id" = gen_random_uuid();--> statement-breakpoint
INSERT INTO "companies" ("id", "legal_name")
SELECT "company_id", CASE
  WHEN "name" ~ '[^[:space:]]' THEN "name"
  WHEN "email" ~ '[^[:space:]]' THEN "email"
  ELSE 'Entreprise'
END FROM "users";--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "company_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "company_history" ADD CONSTRAINT "company_history_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company_history" ADD CONSTRAINT "company_history_changed_by_users_id_fk" FOREIGN KEY ("changed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "company_history_company_id_idx" ON "company_history" USING btree ("company_id","changed_at" desc);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "users_company_id_idx" ON "users" USING btree ("company_id");