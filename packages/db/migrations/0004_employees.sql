CREATE TYPE "public"."contract_type" AS ENUM('CDI', 'CDD');--> statement-breakpoint
CREATE TYPE "public"."employee_status" AS ENUM('cadre', 'non_cadre');--> statement-breakpoint
CREATE TABLE "employees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"company_id" uuid NOT NULL,
	"last_name" text NOT NULL,
	"first_name" text NOT NULL,
	"nir" text NOT NULL,
	"birth_date" date NOT NULL,
	"address_line1" text NOT NULL,
	"address_line2" text,
	"postal_code" text NOT NULL,
	"city" text NOT NULL,
	"job_title" text NOT NULL,
	"classification" text,
	"status" "employee_status" NOT NULL,
	"contract_type" "contract_type" NOT NULL,
	"hire_date" date NOT NULL,
	"exit_date" date,
	"monthly_hours" numeric(6, 2) DEFAULT '151.67' NOT NULL,
	"base_salary_cents" bigint NOT NULL,
	"pas_rate" numeric(7, 4),
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "employees_last_name_not_blank" CHECK ("employees"."last_name" ~ '[^[:space:]]'),
	CONSTRAINT "employees_first_name_not_blank" CHECK ("employees"."first_name" ~ '[^[:space:]]'),
	CONSTRAINT "employees_nir_format" CHECK ("employees"."nir" ~ '^[0-9]{5}(2A|2B|[0-9]{2})[0-9]{8}$'),
	CONSTRAINT "employees_exit_after_hire" CHECK ("employees"."exit_date" >= "employees"."hire_date"),
	CONSTRAINT "employees_monthly_hours_positive" CHECK ("employees"."monthly_hours" > 0 and "employees"."monthly_hours" <> 'NaN'),
	CONSTRAINT "employees_base_salary_range" CHECK ("employees"."base_salary_cents" between 0 and 9007199254740991),
	CONSTRAINT "employees_pas_rate_range" CHECK ("employees"."pas_rate" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "employees" ADD CONSTRAINT "employees_company_id_companies_id_fk" FOREIGN KEY ("company_id") REFERENCES "public"."companies"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "employees_company_id_idx" ON "employees" USING btree ("company_id");--> statement-breakpoint
CREATE UNIQUE INDEX "employees_company_id_nir_active_unique" ON "employees" USING btree ("company_id","nir") WHERE "employees"."archived_at" is null;