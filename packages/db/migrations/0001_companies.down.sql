-- Reverts 0001_companies.sql. The column of users and the history go before companies, which
-- they reference; dropping the column drops its index and foreign key.
ALTER TABLE "users" DROP COLUMN "company_id";
--> statement-breakpoint
DROP TABLE "company_history";
--> statement-breakpoint
DROP TABLE "companies";
