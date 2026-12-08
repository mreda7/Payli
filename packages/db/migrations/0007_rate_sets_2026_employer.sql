-- The 2026 rate reference, part 2 (M3-US1-T4): the employer rates of the 21 contributions and
-- the mainland PAS neutral grids of the four 2026 rate sets seeded by 0006_rate_sets_2026. With
-- them, getRateSet accepts these sets. It also caps the FNAL base at 1 PMSS.
--
-- Values from the table validated on 2026-12-08: [P] PRD annex, [S] secondary sources read on
-- 2026-12-08 (legisocial, CCI). They must still be checked against the official texts before
-- going live. Each comment gives the official reference.
-- Idempotent through the migration journal: the migrator runs this file once.
--
-- Employer rates in percent, identical in the four sets.
UPDATE "rates" r SET "employer_rate" = v."employer_rate"
FROM "rate_sets" s, (VALUES
  -- Maladie 13 %, allocations familiales 5.25 %: no reduced rate in 2026 [P]
  -- Old-age insurance 8.55 % capped (T1), 2.11 % uncapped [S]
  -- Unemployment 4.00 % and AGS 0.25 % up to 4 PMSS [S]
  -- FNAL 0.10 % (fewer than 50 employees), CSA 0.30 %, dialogue social 0.016 % [S]
  -- https://www.urssaf.fr/accueil/outils-documentation/taux-baremes/taux-cotisations-secteur-prive.html
  ('maladie', 13.00::numeric),
  ('vieillesse_plafonnee', 8.55),
  ('vieillesse_deplafonnee', 2.11),
  ('allocations_familiales', 5.25),
  ('chomage', 4.00),
  ('ags', 0.25),
  ('fnal', 0.10),
  ('csa', 0.30),
  ('dialogue_social', 0.016),
  -- Vocational training 0.55 % (fewer than 11 employees) [S]; apprenticeship tax 0.68 %
  -- (0.59 % + 0.09 % balance) [S]
  -- https://www.urssaf.fr/accueil/employeur/cotisations/liste-cotisations/formation-professionnelle.html
  -- https://www.urssaf.fr/accueil/employeur/cotisations/liste-cotisations/taxe-apprentissage.html
  ('formation_professionnelle', 0.55),
  ('taxe_apprentissage', 0.68),
  -- AGIRC-ARRCO employer share: T1 4.72 % (7.87 % in total [P]), T2 12.95 % (21.59 % in total
  -- [P]) [S]; CEG T1 1.29 %, T2 1.62 % [P]; CET 0.21 % (0.35 % in total [P]) [S]; APEC 0.036 % [P]
  -- Cadre provident scheme: 1.50 % on T1, the legal minimum, used as the default [S]
  -- https://www.agirc-arrco.fr/mon-entreprise/calculer-et-declarer/calcul-des-cotisations-de-retraite-complementaire/
  ('agirc_arrco_T1', 4.72),
  ('agirc_arrco_T2', 12.95),
  ('ceg_T1', 1.29),
  ('ceg_T2', 1.62),
  ('cet', 0.21),
  ('apec', 0.036),
  ('prevoyance_cadre', 1.50)
  -- CSG and CRDS are employee-only: employer rate stays 0 %
  -- https://boss.gouv.fr/portail/accueil/autres-cotisations-et-contributions/csg-crds.html
) AS v ("code", "employer_rate")
WHERE r."rate_set_id" = s."id" AND r."code" = v."code"
  AND s."valid_from" BETWEEN '2026-01-01' AND '2026-12-31';
--> statement-breakpoint
-- FNAL base: under 50 employees, the 0.10 % rate applies to pay capped at 1 PMSS (0.50 % on the
-- whole pay only from 50 employees). Corrects the uncapped base seeded by 0006 (decided by the
-- user on 2026-12-08, checked on secondary sources: CCI Paris, CAPEB, Tissot, PayFit)
-- https://www.urssaf.fr/accueil/employeur/cotisations/liste-cotisations/fnal.html
UPDATE "rates" r SET "ceiling_multiplier" = 1
FROM "rate_sets" s
WHERE r."rate_set_id" = s."id" AND r."code" = 'fnal'
  AND s."valid_from" BETWEEN '2026-01-01' AND '2026-12-31';
--> statement-breakpoint
-- Mainland PAS neutral grids: monthly taxable pay in cents, lower bound included, upper bound
-- excluded, last bracket open; rate in percent. Grid 2025 for the set from 01/01 to 30/04, grid
-- 2026 from 01/05 on.
-- 2025: BOI-BAREME-000037-20250410, grid from 1 May 2025 (loi n° 2025-127)
-- https://bofip.impots.gouv.fr/bofip/11255-PGP.html/identifiant=BOI-BAREME-000037-20250410
-- 2026: BOI-BAREME-000037-20260407, grid from 1 May 2026
-- https://bofip.impots.gouv.fr/bofip/11255-PGP.html/identifiant=BOI-BAREME-000037-20260407
INSERT INTO "pas_neutral_grid" ("rate_set_id", "zone", "lower_bound_cents", "upper_bound_cents", "rate")
SELECT s."id", 'mainland', g."lower_bound_cents", g."upper_bound_cents", g."rate"
FROM "rate_sets" s
JOIN (VALUES
  (2025, 0::bigint, 162000::bigint, 0::numeric),
  (2025, 162000, 168300, 0.5),
  (2025, 168300, 179100, 1.3),
  (2025, 179100, 191100, 2.1),
  (2025, 191100, 204200, 2.9),
  (2025, 204200, 215100, 3.5),
  (2025, 215100, 229400, 4.1),
  (2025, 229400, 271400, 5.3),
  (2025, 271400, 310700, 7.5),
  (2025, 310700, 353900, 9.9),
  (2025, 353900, 398300, 11.9),
  (2025, 398300, 464800, 13.8),
  (2025, 464800, 557400, 15.8),
  (2025, 557400, 697400, 17.9),
  (2025, 697400, 871100, 20),
  (2025, 871100, 1209100, 24),
  (2025, 1209100, 1637600, 28),
  (2025, 1637600, 2570600, 33),
  (2025, 2570600, 5506200, 38),
  (2025, 5506200, NULL, 43),
  (2026, 0, 163500, 0),
  (2026, 163500, 169800, 0.5),
  (2026, 169800, 180700, 1.3),
  (2026, 180700, 192800, 2.1),
  (2026, 192800, 206000, 2.9),
  (2026, 206000, 217000, 3.5),
  (2026, 217000, 231500, 4.1),
  (2026, 231500, 273800, 5.3),
  (2026, 273800, 313500, 7.5),
  (2026, 313500, 357100, 9.9),
  (2026, 357100, 401900, 11.9),
  (2026, 401900, 469000, 13.8),
  (2026, 469000, 562400, 15.8),
  (2026, 562400, 703700, 17.9),
  (2026, 703700, 878900, 20),
  (2026, 878900, 1220000, 24),
  (2026, 1220000, 1652300, 28),
  (2026, 1652300, 2593700, 33),
  (2026, 2593700, 5555800, 38),
  (2026, 5555800, NULL, 43)
) AS g ("grid", "lower_bound_cents", "upper_bound_cents", "rate")
  ON g."grid" = CASE WHEN s."valid_from" < '2026-05-01' THEN 2025 ELSE 2026 END
WHERE s."valid_from" BETWEEN '2026-01-01' AND '2026-12-31';
