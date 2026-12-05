-- Reverts 0003_company_legal_name_nullable.sql. Companies created since then without a legal
-- name (sign-up before onboarding) get the same placeholder as 0001_companies.sql, so the
-- column can be required again. Onboarding overwrites it.
UPDATE "companies" SET "legal_name" = 'Entreprise' WHERE "legal_name" IS NULL;
--> statement-breakpoint
ALTER TABLE "companies" ALTER COLUMN "legal_name" SET NOT NULL;
