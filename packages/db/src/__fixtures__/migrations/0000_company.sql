CREATE TABLE "company" ("id" serial PRIMARY KEY, "name" text NOT NULL);
--> statement-breakpoint
CREATE INDEX "company_name_idx" ON "company" ("name");
