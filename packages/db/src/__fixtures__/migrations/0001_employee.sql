CREATE TYPE "contract" AS ENUM ('cdi', 'cdd');
--> statement-breakpoint
CREATE TABLE "employee" (
  "id" serial PRIMARY KEY,
  "company_id" integer NOT NULL REFERENCES "company" ("id"),
  "contract" "contract" NOT NULL
);
