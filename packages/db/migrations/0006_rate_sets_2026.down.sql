-- Reverts 0006_rate_sets_2026.sql: removes the four 2026 rate sets; their rates, constants and
-- PAS neutral grid go with them (on delete cascade).
DELETE FROM "rate_sets"
WHERE ("valid_from", "valid_to") IN (
  ('2026-01-01', '2026-04-30'),
  ('2026-05-01', '2026-05-31'),
  ('2026-06-01', '2026-11-30'),
  ('2026-12-01', '2026-12-31')
);
