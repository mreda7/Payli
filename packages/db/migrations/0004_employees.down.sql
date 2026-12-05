-- Reverts 0004_employees.sql. The table goes before the enum types its columns use; dropping it
-- drops its indexes and foreign key.
-- Destructive: every employee is lost. In production, prefer a corrective migration
-- (packages/db/README.md).
DROP TABLE "employees";
--> statement-breakpoint
DROP TYPE "public"."employee_status";
--> statement-breakpoint
DROP TYPE "public"."contract_type";
