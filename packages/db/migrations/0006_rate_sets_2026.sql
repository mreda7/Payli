-- The 2026 rate reference, part 1 (M3-US1-T3): the four rate sets of 2026, their constants and
-- the employee side of the 21 contributions. M3-US1-T4 fills in the employer rates (0 here) and
-- the PAS neutral grid; until then getRateSet refuses these sets, which is expected.
--
-- Values from the table validated on 2026-12-08: [P] PRD annex, [S] secondary sources read on
-- 2026-12-08 (legisocial, CCI, actualites-paie, URSSAF CFPTA guide). They must still be checked
-- against the official texts before going live. Each comment gives the official reference.
-- Idempotent through the migration journal: the migrator runs this file once.
--
-- Four sets, contiguous over 2026 (rate_sets_no_overlap refuses any overlap):
--   SMIC hourly 12.02 € until 31/05, 12.31 € from 01/06 (arrêté du 22/05/2026) [P],
--   12.51 € from 01/12 (JO of 26/11/2026; validated by the user on 2026-12-08)
--   https://www.urssaf.fr/accueil/outils-documentation/taux-baremes/montant-smic.html
--   https://www.insee.fr/fr/statistiques/1375188
INSERT INTO "rate_sets" ("label", "valid_from", "valid_to") VALUES
  ('2026 — janvier à avril', '2026-01-01', '2026-04-30'),
  ('2026 — mai', '2026-05-01', '2026-05-31'),
  ('2026 — juin à novembre', '2026-06-01', '2026-11-30'),
  ('2026 — décembre', '2026-12-01', '2026-12-31');
--> statement-breakpoint
-- Hourly SMIC, in cents: 1202 [P], 1231 from 01/06 [P], 1251 from 01/12
-- https://www.urssaf.fr/accueil/outils-documentation/taux-baremes/montant-smic.html
-- https://www.legifrance.gouv.fr (arrêté du 22 mai 2026 relevant le salaire minimum de croissance)
-- 1251: https://www.insee.fr/fr/statistiques/1375188 (Journal officiel of 26/11/2026, in force
-- 01/12/2026, published by Insee on 03/12/2026)
INSERT INTO "constants" ("rate_set_id", "code", "unit", "value_cents")
SELECT "id", 'smic_hourly', 'cents', CASE
  WHEN "valid_from" < '2026-06-01' THEN 1202
  WHEN "valid_from" < '2026-12-01' THEN 1231
  ELSE 1251
END
FROM "rate_sets" WHERE "valid_from" BETWEEN '2026-01-01' AND '2026-12-31';
--> statement-breakpoint
-- Constants identical in the four sets.
INSERT INTO "constants" ("rate_set_id", "code", "unit", "value_cents", "value_decimal")
SELECT s."id", c."code", c."unit"::"constant_unit", c."value_cents", c."value_decimal"
FROM "rate_sets" s
CROSS JOIN (VALUES
  -- PMSS 4 005 € [P]
  -- https://www.urssaf.fr/accueil/outils-documentation/taux-baremes/plafonds-securite-sociale.html
  ('pmss', 'cents', 400500::bigint, NULL::numeric),
  -- RGDU: reference SMIC frozen at 12.02 € all year, December included (décret 2026-509), Tmin 0.0200, Tdelta 0.3781 (FNAL
  -- 0.10 %) and 0.3821 (FNAL 0.50 %), P 1.75, zero from 3 SMIC [P]
  -- https://boss.gouv.fr/portail/accueil/allegements-de-cotisations/reduction-generale.html
  ('rgdu_smic_reference', 'cents', 1202, NULL),
  ('rgdu_t_min', 'factor', NULL, 0.0200),
  ('rgdu_t_delta_under_50', 'factor', NULL, 0.3781),
  ('rgdu_t_delta_50_or_more', 'factor', NULL, 0.3821),
  ('rgdu_exponent', 'factor', NULL, 1.75),
  ('rgdu_smic_ceiling_multiplier', 'factor', NULL, 3),
  -- CSG/CRDS base: 98.25 % of gross pay (1.75 % abatement) up to 4 PMSS, 100 % above [S]
  -- https://boss.gouv.fr/portail/accueil/autres-cotisations-et-contributions/csg-crds.html
  ('csg_base_abatement', 'rate', NULL, 1.75),
  ('csg_base_abatement_pmss_ceiling', 'factor', NULL, 4)
) AS c ("code", "unit", "value_cents", "value_decimal")
WHERE s."valid_from" BETWEEN '2026-01-01' AND '2026-12-31';
--> statement-breakpoint
-- The 21 contributions, identical in the four sets. employee_rate in percent; employer_rate is
-- left at its default 0 until M3-US1-T4. ceiling_multiplier in PMSS (NULL: no cap).
-- No reduced maladie / allocations familiales rate in 2026 (removed) [P].
INSERT INTO "rates" ("rate_set_id", "code", "label", "base_kind", "ceiling_multiplier", "condition", "employee_rate")
SELECT s."id", r."code", r."label", r."base_kind"::"rate_base_kind", r."ceiling_multiplier",
  r."condition"::"rate_condition", r."employee_rate"
FROM "rate_sets" s
CROSS JOIN (VALUES
  -- Employee share 0 % [P]
  -- https://www.urssaf.fr/accueil/outils-documentation/taux-baremes/taux-cotisations-secteur-prive.html
  ('maladie', 'Assurance maladie', 'brut', NULL::numeric, 'always', 0::numeric),
  -- Capped old-age insurance: 6.90 % on T1 [S] (same URSSAF page)
  ('vieillesse_plafonnee', 'Assurance vieillesse plafonnée', 'T1', 1, 'always', 6.90),
  -- Uncapped old-age insurance: 0.40 % on gross pay [S] (same URSSAF page)
  ('vieillesse_deplafonnee', 'Assurance vieillesse déplafonnée', 'brut', NULL, 'always', 0.40),
  -- Employee share 0 % [P] (same URSSAF page)
  ('allocations_familiales', 'Allocations familiales', 'brut', NULL, 'always', 0),
  -- AGIRC-ARRCO, called rates T1 7.87 % (3.15 % employee), T2 21.59 % (8.64 % employee) [S]
  -- CEG T1 2.15 % (0.86 % employee), T2 2.70 % (1.08 % employee) [P]
  -- CET 0.35 % (0.14 % employee) when pay > PMSS, up to 8 PMSS [S]
  -- APEC 0.06 % (0.024 % employee), cadres, T1 + T2 base capped at 4 PMSS [P]: stored as gross
  -- pay capped at 4 PMSS, which equals T1 + T2 up to 4 PMSS (T1 + T2 is gross pay up to 8 PMSS)
  -- https://www.agirc-arrco.fr/mon-entreprise/calculer-et-declarer/calcul-des-cotisations-de-retraite-complementaire/
  ('agirc_arrco_T1', 'Retraite complémentaire AGIRC-ARRCO T1', 'T1', 1, 'always', 3.15),
  ('agirc_arrco_T2', 'Retraite complémentaire AGIRC-ARRCO T2', 'T2', 8, 'always', 8.64),
  ('ceg_T1', 'Contribution d''équilibre général T1', 'T1', 1, 'always', 0.86),
  ('ceg_T2', 'Contribution d''équilibre général T2', 'T2', 8, 'always', 1.08),
  ('cet', 'Contribution d''équilibre technique', 'total', 8, 'above_pmss', 0.14),
  ('apec', 'APEC', 'brut', 4, 'cadre', 0.024),
  -- Employer-only contributions: employee share 0 % [S]
  -- https://www.urssaf.fr/accueil/outils-documentation/taux-baremes/taux-cotisations-secteur-prive.html
  ('chomage', 'Assurance chômage', 'brut', 4, 'always', 0),
  ('ags', 'AGS', 'brut', 4, 'always', 0),
  ('fnal', 'FNAL', 'brut', NULL, 'always', 0),
  ('csa', 'Contribution solidarité autonomie', 'brut', NULL, 'always', 0),
  ('formation_professionnelle', 'Formation professionnelle', 'brut', NULL, 'always', 0),
  ('taxe_apprentissage', 'Taxe d''apprentissage', 'brut', NULL, 'always', 0),
  ('dialogue_social', 'Contribution au dialogue social', 'brut', NULL, 'always', 0),
  -- Cadre provident scheme (1.50 % employer on T1): employee share 0 % [S]
  -- https://www.agirc-arrco.fr/mon-entreprise/calculer-et-declarer/calcul-des-cotisations-de-retraite-complementaire/
  ('prevoyance_cadre', 'Prévoyance cadre', 'T1', 1, 'cadre', 0),
  -- CSG 6.80 % deductible, 2.40 % non-deductible, CRDS 0.50 %, on the CSG/CRDS base [S]
  -- https://boss.gouv.fr/portail/accueil/autres-cotisations-et-contributions/csg-crds.html
  ('csg_deductible', 'CSG déductible de l''impôt sur le revenu', 'csg_base', NULL, 'always', 6.80),
  ('csg_non_deductible', 'CSG non déductible de l''impôt sur le revenu', 'csg_base', NULL, 'always', 2.40),
  ('crds', 'CRDS non déductible de l''impôt sur le revenu', 'csg_base', NULL, 'always', 0.50)
) AS r ("code", "label", "base_kind", "ceiling_multiplier", "condition", "employee_rate")
WHERE s."valid_from" BETWEEN '2026-01-01' AND '2026-12-31';
