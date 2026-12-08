-- Reverts 0007_rate_sets_2026_employer.sql: the employer rates of the four 2026 rate sets go back
-- to 0 and their PAS neutral grids are deleted. The sets, constants and employee rates stay.
UPDATE "rates" SET "employer_rate" = 0
WHERE "rate_set_id" IN (
  SELECT "id" FROM "rate_sets" WHERE "valid_from" BETWEEN '2026-01-01' AND '2026-12-31'
);
DELETE FROM "pas_neutral_grid"
WHERE "rate_set_id" IN (
  SELECT "id" FROM "rate_sets" WHERE "valid_from" BETWEEN '2026-01-01' AND '2026-12-31'
);
