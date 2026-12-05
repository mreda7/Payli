-- Reverts 0002_company_onboarding_drafts.sql; dropping the table drops its foreign key.
-- Destructive: every onboarding draft is lost. Users only have to type their company again.
DROP TABLE "company_onboarding_drafts";
