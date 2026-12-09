# Payli — PRD (validé)

> Statut : **VALIDÉ** le 2026-12-03. Tickets dans Linear (projet Payli, BON-5 → BON-95). Mis à jour le 2026-12-03 : socle SDLC (CodeRabbit, Playwright, Sentry, CD, migrations réversibles)
> Référence : [00-product-vision.md](./00-product-vision.md)
> Règle de découpage : **1 tâche = 1 PR d'environ 400 lignes de code au plus**, sans compter les tests, les lockfiles ni les fichiers générés. Au-delà, la description de la PR justifie le dépassement, par exemple quand découper livrerait un état incohérent. Cette règle remplace le « ≤ 300 lignes » encore écrit dans certains tickets (décision du 2026-12-03).
> Labels : `db` · `backend` · `frontend` · `tests` · `evals` · `devops`

## Conventions

- **ID des tâches** : `M{milestone}-US{story}-T{n}`.
- **Types de tâches** : Schéma Drizzle + migration réversible (`db`), Contrat Zod (`backend`), API Hono (`backend`), UI v0/shadcn (`frontend`), Tests Vitest et E2E Playwright (`tests`), Evals Promptfoo (`evals`), CI/CD, CodeRabbit, Sentry (`devops`).
- **Argent** : `bigint` en centimes côté base, `number` entier côté TypeScript (`Cents`). Les taux sont stockés en `numeric(7,4)` (pourcentage) et manipulés en TypeScript comme un entier `Rate` en millionièmes, soit des basis points ×100 (6,90 % = 69 000). Le calcul `base × taux` se fait en `bigint`, sans `decimal.js`. L'arrondi au centime se fait au demi supérieur, symétrique pour les montants négatifs. Décision prise dans M0-US1-T4, voir `packages/contracts/src/money.ts`.
- **Langues** : l'interface est en **français** pour le MVP, l'anglais est prévu après le MVP. Le socle i18n (`next-intl`) est posé dès M0 : aucun texte d'interface en dur, les textes viennent de `messages/<locale>.json`. L'API est neutre en langue : elle renvoie des `code` d'erreur et le web les traduit. Les montants et les dates sont formatés selon la locale active. **Le bulletin PDF et les libellés légaux (mentions obligatoires, rubriques) restent toujours en français.** Décision du 2026-12-03.
- **Definition of Done** (pour toute PR) : lint et typecheck verts, tests Vitest verts, PR d'environ 400 lignes de code au plus (tests, lockfiles et fichiers générés exclus, dépassement justifié dans la description), contrat Zod à jour si l'API change, **review CodeRabbit sans commentaire bloquant**, **migration réversible** (up et down testés en CI) si le schéma change, **E2E Playwright vert** si un parcours utilisateur est touché.

### Barrière déterministe et IA
- **Le MVP ne contient aucune brique LLM.** Le calcul de paie, les contrôles et le PDF sont 100 % déterministes : fonctions pures, référentiel versionné, tests au centime près. Il n'y a donc aucun test Promptfoo dans le MVP.
- **Règle pour la suite** : toute fonctionnalité qui appelle un LLM (import de variables depuis un document, explication du bulletin, détection d'anomalies…) doit avoir un ticket `evals` Promptfoo avec un jeu de cas versionné et un seuil bloquant en CI. Un LLM **ne produit jamais un montant** : sa sortie passe par un schéma Zod puis par le moteur déterministe.

### Observabilité (Sentry)
- Tracing distribué web → API sur les flux critiques : **recalcul d'un bulletin, clôture d'une campagne, génération des PDF**. Ces flux ont des alertes dédiées.
- **Aucune donnée personnelle dans Sentry** : le NIR, les salaires et les montants sont filtrés côté SDK (`beforeSend`). Les seuls identifiants autorisés sont `companyId`, `runId` et `payslipId`.

---

## M0 — Fondations (socle technique)

### M0-US1 — En tant que développeur, je dispose d'un monorepo prêt à l'emploi
**Critères d'acceptation**
- `pnpm i && pnpm dev` démarre l'API et le web en local.
- `pnpm test`, `pnpm lint` et `pnpm typecheck` passent en CI (GitHub Actions).
- Postgres local via `docker compose`, migrations Drizzle exécutables.

| ID | Tâche | Label |
|---|---|---|
| M0-US1-T1 | Init monorepo pnpm + turbo, tsconfig base, ESLint/Prettier | devops |
| M0-US1-T2 | `packages/db` : config Drizzle, client Postgres, docker-compose, script de migration | db |
| M0-US1-T3 | `apps/api` : bootstrap Hono, healthcheck, gestion d'erreurs, validation Zod (`@hono/zod-validator`) | backend |
| M0-US1-T4 | `packages/contracts` : type `Cents`, type `Rate`, helpers d'arrondi + tests | tests |
| M0-US1-T5 | `apps/web` : Next.js + shadcn/ui, layout de base, client API typé | frontend |
| M0-US1-T6 | CI GitHub Actions (lint, typecheck, test avec service Postgres) | devops |
| M0-US1-T7 | i18n : socle `next-intl` (FR seul), textes extraits, API neutre en langue, formats via `Intl` | frontend |

### M0-US2 — En tant que dirigeant, je crée un compte et je me connecte
**Critères d'acceptation**
- Inscription et connexion par email + mot de passe. La session est sécurisée (cookie httpOnly).
- Un utilisateur appartient à exactement une entreprise (MVP).
- Toute route métier sans session renvoie 401.

| ID | Tâche | Label |
|---|---|---|
| M0-US2-T1 | Schéma `users`, `sessions` (adapter Better Auth) | db |
| M0-US2-T2 | Intégration auth dans Hono + middleware `requireAuth` + contexte `companyId` | backend |
| M0-US2-T3 | UI : pages inscription / connexion (v0) | frontend |
| M0-US2-T4 | Tests : inscription, connexion, 401 et isolation tenant | tests |
| M0-US2-T5 | E2E Playwright : inscription → connexion → déconnexion, accès protégé redirigé | tests |

### M0-US3 — En tant qu'équipe, je livre en continu avec des barrières de qualité automatiques
**Critères d'acceptation**
- Chaque migration a un `down` testé en CI (up → down → up sur une base vide).
- CodeRabbit relit chaque PR selon des règles propres au projet. Un commentaire bloquant empêche le merge.
- Les E2E Playwright tournent en CI sur l'app complète (web + API + Postgres seedé).
- Les erreurs et les traces web → API remontent dans Sentry, sans donnée personnelle. Une release Sentry est créée par déploiement.
- Chaque PR a un environnement de preview. Un merge sur `main` déploie en production (hébergement UE) après migration.

| ID | Tâche | Label |
|---|---|---|
| M0-US3-T1 | Migrations réversibles : convention up/down, script `db:rollback`, job CI up → down → up | db |
| M0-US3-T2 | CodeRabbit : `.coderabbit.yaml` avec des règles par chemin (moteur pur, `Cents`, down obligatoire, NIR jamais loggé). Check non requis : dépôt privé sur GitHub Free, décision du 2026-12-03 | devops |
| M0-US3-T3 | Socle Playwright : config, fixtures (auth, seed), job CI E2E avec artefacts (traces, vidéos) | tests |
| M0-US3-T4 | Sentry : SDK Hono + Next.js, tracing distribué, filtrage des données personnelles, source maps et releases en CI | devops |
| M0-US3-T5 | CD GitHub Actions : preview par PR, déploiement prod sur `main` (UE), migrations automatiques, rollback | devops |

---

## M1 — Entreprise

### M1-US1 — En tant que dirigeant, je renseigne les informations légales de mon entreprise
**Critères d'acceptation**
- Champs : raison sociale, SIRET (14 chiffres, clé de Luhn valide), code APE/NAF, adresse, IDCC (4 chiffres, optionnel), taux AT/MP (%), effectif (calculé, mais modifiable), date de début de la première paie.
- Les données sont modifiables tant qu'aucune campagne n'est clôturée. Ensuite, la modification est historisée.
- Un formulaire invalide affiche les erreurs champ par champ (messages traduits côté web à partir des codes d'erreur de l'API).

| ID | Tâche | Label |
|---|---|---|
| M1-US1-T1 | Schéma `companies` (+ FK `users.company_id`) + migration | db |
| M1-US1-T2 | Contrat Zod `CompanyInput` / `Company` (validateur Luhn pour le SIRET, APE, IDCC) | backend |
| M1-US1-T3 | API Hono `GET/PUT /company` | backend |
| M1-US1-T4 | UI onboarding entreprise (formulaire en plusieurs étapes, v0) | frontend |
| M1-US1-T5 | Tests : validateurs Zod + routes company | tests |
| M1-US1-T6 | E2E Playwright : onboarding entreprise complet (erreurs SIRET affichées, succès → redirection) | tests |

---

## M2 — Salariés

### M2-US1 — En tant que dirigeant, j'ajoute et je gère mes salariés
**Critères d'acceptation**
- Champs : nom, prénom, NIR (15 caractères avec clé de contrôle, Corse 2A/2B gérée), date de naissance, adresse, emploi, classification, statut (`cadre` / `non_cadre`), contrat (`CDI` / `CDD`), date d'entrée, date de sortie (optionnelle), temps de travail (heures mensuelles, 151,67 par défaut), salaire de base mensuel brut (centimes), taux PAS (%, optionnel : à défaut, taux neutre).
- Refus si le salaire de base est inférieur au SMIC proratisé (`salaire < SMIC horaire × heures`), avec un message explicite.
- Liste paginée avec recherche par nom. Archivage (soft delete) plutôt que suppression.
- Le NIR est masqué dans la liste (seuls les 5 derniers caractères sont affichés).

| ID | Tâche | Label |
|---|---|---|
| M2-US1-T1 | Schéma `employees` + enums (statut, contrat) + index `company_id` | db |
| M2-US1-T2 | Contrat Zod `EmployeeInput` / `Employee` (NIR, dates cohérentes, heures) | backend |
| M2-US1-T3 | API Hono CRUD `/employees` (liste paginée, archivage) + scoping tenant | backend |
| M2-US1-T4 | Règle de contrôle du SMIC (lit le référentiel M3-US1) dans la validation métier | backend |
| M2-US1-T5 | UI liste des salariés (table, recherche, statut) — v0 | frontend |
| M2-US1-T6 | UI formulaire de création/édition d'un salarié — v0 | frontend |
| M2-US1-T7 | Tests : validateur NIR, règle SMIC, CRUD, isolation tenant | tests |
| M2-US1-T8 | E2E Playwright : créer, éditer et archiver un salarié, refus sous le SMIC, NIR masqué | tests |

---

## M3 — Moteur de calcul de paie (`packages/payroll-engine`)

> C'est le cœur du produit. Le package est **pur** : aucun accès réseau ni base de données. Il est entièrement couvert par Vitest et vérifié sur des cas de référence calculés à la main.

### M3-US1 — En tant que système, je dispose d'un référentiel de taux versionné
**Critères d'acceptation**
- Table `rate_sets` (`valid_from`, `valid_to`, `label`) et table `rates` (`code`, `base_kind` (`brut` / `T1` / `T2` / `csg_base` / `total`), `employee_rate`, `employer_rate`, `ceiling_multiplier`, `condition`).
- Constantes : SMIC horaire, PMSS, seuils des taux réduits (maladie et allocations familiales en multiples du SMIC), grille du taux neutre PAS.
- `getRateSet(date)` renvoie l'unique jeu de taux applicable à la date, et lève une erreur sinon.
- Seed avec les valeurs **2026**, chacune accompagnée de la référence de sa source en commentaire. Ces valeurs doivent être vérifiées avant la mise en production.

| ID | Tâche | Label |
|---|---|---|
| M3-US1-T1 | Schéma `rate_sets`, `rates`, `constants`, `pas_neutral_grid` | db |
| M3-US1-T2 | Contrat Zod `RateSet` (format consommé par le moteur) + repository `getRateSet(date)` | backend |
| M3-US1-T3 | Seed 2026 : constantes et cotisations salariales | db |
| M3-US1-T4 | Seed 2026 : cotisations patronales et grille du taux neutre PAS | db |
| M3-US1-T5 | Tests : sélection par date, chevauchement interdit, complétude des codes | tests |

### M3-US2 — En tant que système, je calcule le salaire brut d'un mois
**Critères d'acceptation**
- Brut = base mensuelle proratisée à l'entrée ou à la sortie + heures supplémentaires (+25 % jusqu'à la 8ᵉ heure hebdomadaire, +50 % au-delà) + primes − retenues pour absence.
- Méthode d'absence MVP : **heures réelles** (méthode retenue par la Cour de cassation et utilisée par PayFit) : `retenue = salaire de base × heures d'absence / heures réelles du mois`, où heures réelles du mois = jours ouvrés du mois × durée journalière contractuelle. Elle varie donc chaque mois (≠ 151,67).
- Fonction pure `computeGross(input): GrossResult` qui renvoie les lignes détaillées.

| ID | Tâche | Label |
|---|---|---|
| M3-US2-T1 | Types du moteur (`PayslipInput`, `PayslipLine`, `PayslipResult`) dans contracts | backend |
| M3-US2-T2 | `computeGross` : base, proratisation entrée/sortie, absences | backend |
| M3-US2-T3 | `computeGross` : heures supplémentaires et primes (soumises / non soumises) | backend |
| M3-US2-T4 | Tests : 10 cas de référence pour le brut (temps partiel, entrée le 15, absences, heures supplémentaires) | tests |

### M3-US3 — En tant que système, je calcule les cotisations et le net
**Critères d'acceptation**
- Tranches : T1 = min(brut, PMSS proratisé), T2 = min(max(brut − PMSS, 0), 7 × PMSS).
- Assiette CSG/CRDS = 98,25 % du brut (abattement plafonné à 4 PMSS) + part patronale de la prévoyance et de la mutuelle (0 dans le MVP).
- **2026 : les taux réduits maladie (7 %) et allocations familiales (3,45 %) sont supprimés**. Taux uniques : maladie 13 %, allocations familiales 5,25 %. Leur effet est absorbé dans la RGDU.
- **RGDU** (réduction générale dégressive unique, 2026) : `C = Tmin + Tdelta × [½ × (3 × SMIC annuel / rémunération annuelle brute − 1)]^1,75`, avec Tmin = 0,0200, P = 1,75 et Tdelta = 0,3781 (FNAL 0,10 %) ou 0,3821 (FNAL 0,50 %). Nulle à partir de 3 SMIC. SMIC de référence gelé à 12,02 € pour 2026 (décret n° 2026-509 du 12/06/2026). Cas de test URSSAF : 2 000 € avec FNAL à 0,50 % → C = 0,3178. Affichée en ligne négative.
- Réduction de cotisations salariales sur les heures supplémentaires.
- Sorties : total salarial, total patronal, **net social**, **net imposable** (net + CSG non déductible + CRDS), PAS = arrondi(net imposable × taux), **net à payer**, coût employeur.
- Chaque ligne contient `code`, `label`, `base`, `employeeRate`, `employeeAmount`, `employerRate`, `employerAmount`.
- Arrondi au centime par ligne (demi supérieur). Les totaux sont la somme des lignes arrondies.

| ID | Tâche | Label |
|---|---|---|
| M3-US3-T1 | Calcul des assiettes (T1, T2, CSG) avec proratisation du PMSS | backend |
| M3-US3-T2 | Application générique des taux du référentiel → lignes de cotisation | backend |
| M3-US3-T3 | Taux conditionnels par période (taux réduits si encore en vigueur, aucun en 2026) + AT/MP de l'entreprise | backend |
| M3-US3-T4 | RGDU (réduction générale dégressive unique, 2026) | backend |
| M3-US3-T5 | Réduction de cotisations salariales sur les heures supplémentaires + exonération fiscale | backend |
| M3-US3-T6 | Net social, net imposable, PAS (taux personnalisé ou neutre), net à payer, coût employeur | backend |
| M3-US3-T7 | Tests : cas de référence non-cadre (SMIC, 2 500 €, 4 500 €) au centime près | tests |
| M3-US3-T8 | Tests : cas de référence cadre (T2, CET), temps partiel, salaire > PMSS | tests |
| M3-US3-T9 | Tests de propriétés (fast-check) : net < brut, coût ≥ brut, déterminisme | tests |

---

## M4 — Campagne de paie mensuelle

### M4-US1 — En tant que dirigeant, j'ouvre la campagne de paie du mois
**Critères d'acceptation**
- Une seule campagne par entreprise et par mois (`YYYY-MM`). États : `draft` → `closed`.
- À l'ouverture, un bulletin brouillon est créé pour chaque salarié actif sur le mois (entrée ≤ fin du mois, sortie absente ou ≥ début du mois).
- Impossible d'ouvrir le mois M+1 si le mois M n'est pas clôturé (exception : la première paie).

| ID | Tâche | Label |
|---|---|---|
| M4-US1-T1 | Schéma `payroll_runs`, `payslips` (statut, snapshot JSON des entrées et du résultat, `rate_set_id`) | db |
| M4-US1-T2 | Contrat Zod `PayrollRun`, `Payslip`, `OpenRunInput` | backend |
| M4-US1-T3 | API Hono `POST /payroll-runs` (ouverture + bulletins brouillons), `GET /payroll-runs` | backend |
| M4-US1-T4 | UI : tableau de bord des campagnes (liste des mois, statut, bouton d'ouverture) | frontend |
| M4-US1-T5 | Tests : unicité, ordre des mois, sélection des salariés actifs | tests |
| M4-US1-T6 | E2E Playwright : ouvrir la première campagne, bouton M+1 désactivé tant que M est ouvert | tests |

### M4-US2 — En tant que dirigeant, je saisis les variables du mois et je vois le calcul en direct
**Critères d'acceptation**
- Variables par salarié : primes (libellé, montant, soumise oui/non), heures supplémentaires à 25 % et 50 %, heures d'absence non rémunérée.
- Chaque modification relance le calcul (moteur M3) et met à jour l'aperçu : brut, net à payer, coût employeur.
- Vue récapitulative de la campagne : totaux brut, net et coût employeur, avec alertes (net négatif, brut < SMIC).

| ID | Tâche | Label |
|---|---|---|
| M4-US2-T1 | Schéma `payslip_variables` | db |
| M4-US2-T2 | Contrat Zod `PayslipVariablesInput` | backend |
| M4-US2-T3 | API Hono `PUT /payslips/:id/variables` → recalcul + persistance du snapshot | backend |
| M4-US2-T4 | API Hono `GET /payroll-runs/:id` (récapitulatif + alertes) | backend |
| M4-US2-T5 | UI : tableau de saisie des variables (édition inline) — v0 | frontend |
| M4-US2-T6 | UI : panneau de détail du bulletin (lignes du calcul, traçabilité) — v0 | frontend |
| M4-US2-T7 | Tests : recalcul, campagne clôturée en lecture seule, alertes | tests |
| M4-US2-T8 | E2E Playwright : saisir des heures supplémentaires et une prime → brut, net et coût mis à jour, panneau de détail | tests |
| M4-US2-T9 | Sentry : span `payslip.recompute` (durée, version du référentiel), alerte sur les erreurs du moteur | devops |

### M4-US3 — En tant que dirigeant, je clôture la campagne
**Critères d'acceptation**
- La clôture est refusée tant qu'une alerte bloquante subsiste.
- La clôture fige les bulletins : snapshot définitif, statut `closed`, plus aucune modification possible (409).
- La clôture déclenche la génération des PDF (M5) de façon asynchrone ou synchrone (MVP : synchrone, ≤ 10 salariés).

| ID | Tâche | Label |
|---|---|---|
| M4-US3-T1 | API Hono `POST /payroll-runs/:id/close` (transaction, verrouillage) | backend |
| M4-US3-T2 | UI : modale de confirmation de clôture + récapitulatif | frontend |
| M4-US3-T3 | Tests : immutabilité après clôture, idempotence, transaction | tests |
| M4-US3-T4 | E2E Playwright : clôture bloquée par une alerte, puis clôture réussie → lecture seule | tests |
| M4-US3-T5 | Sentry : transaction `payroll_run.close` tracée de bout en bout, alerte sur échec ou rollback | devops |

---

## M5 — Bulletin PDF

### M5-US1 — En tant que dirigeant, j'obtiens les bulletins PDF au format clarifié
**Critères d'acceptation**
- Le PDF contient toutes les mentions obligatoires (cf. vision §4), dont le **montant net social**, le net avant impôt, le PAS (taux, base, montant), le net à payer, le total des allègements et le coût employeur.
- Regroupement des cotisations selon le modèle clarifié (Santé, Accidents du travail, Retraite, Famille, Assurance chômage, Autres contributions dues par l'employeur, CSG/CRDS).
- Le PDF est généré à partir du snapshot, sans recalcul. Il est stocké dans un stockage objet (S3 ou équivalent) avec un hash SHA-256 enregistré en base.
- Téléchargement unitaire ou ZIP de la campagne.

| ID | Tâche | Label |
|---|---|---|
| M5-US1-T1 | Mapping des lignes du moteur vers les rubriques du bulletin clarifié (fonction pure) | backend |
| M5-US1-T2 | Template PDF (`@react-pdf/renderer`) : en-tête employeur/salarié, période | backend |
| M5-US1-T3 | Template PDF : tableau des cotisations, nets, PAS, pied de page légal | backend |
| M5-US1-T4 | Schéma `payslip_documents` (URL de stockage, hash) + adaptateur de stockage | db |
| M5-US1-T5 | API Hono : génération à la clôture, `GET /payslips/:id/pdf`, `GET /payroll-runs/:id/zip` | backend |
| M5-US1-T6 | UI : téléchargement depuis la campagne et historique par salarié | frontend |
| M5-US1-T7 | Tests : présence des mentions obligatoires (extraction du texte du PDF), mapping des rubriques | tests |
| M5-US1-T8 | E2E Playwright : télécharger un bulletin PDF et le ZIP de la campagne, historique par salarié | tests |
| M5-US1-T9 | Sentry : span `payslip.pdf.generate`, alertes sur échec de génération, d'upload ou de hash | devops |
| M5-US1-T10 | E2E Playwright « première paie » : de l'inscription au premier PDF (indicateur de succès < 30 min) | tests |

---

## M7 → M9 — Copilote IA

PRD dédié : [prd-copilot-validated.md](./prd-copilot-validated.md) (validé le 2026-12-05, BON-104 → BON-156).

---

## M6 — Post-MVP (non découpé, pour mémoire)
- Congés payés (acquisition, indemnité selon le dixième ou le maintien), arrêts maladie avec IJSS
- Export DSN mensuelle (norme NEODeS), journal de paie CSV pour l'expert-comptable
- Portail salarié, envoi des bulletins par email
- Sortie du salarié : solde de tout compte, certificat de travail, attestation France Travail
- Conventions collectives : grilles de salaires minimaux, primes conventionnelles

---

## Récapitulatif

| Milestone | User Stories | Tâches |
|---|---|---|
| M0 Fondations | 3 | 16 |
| M1 Entreprise | 1 | 6 |
| M2 Salariés | 1 | 8 |
| M3 Moteur de calcul | 3 | 18 |
| M4 Campagne de paie | 3 | 20 |
| M5 Bulletin PDF | 1 | 10 |
| **Total MVP** | **12** | **78** |

## Risques et questions ouvertes
1. **Exactitude des taux 2026** : vérifiés le 2026-12-03 sur des sources secondaires, mis à jour le 2026-12-08 (SMIC de décembre, plafond du FNAL) (voir l'annexe « Paramètres 2026 vérifiés »). Les autres taux restent à confirmer sur les textes officiels (URSSAF, Légifrance, BOFiP). La RGDU est confirmée sur les sources officielles (URSSAF, Légifrance).
2. **Méthode de retenue pour absence** : ~~à confirmer~~ **décidé** : heures réelles, comme PayFit.
3. **Stack d'authentification** : ~~à confirmer~~ **décidé** : Better Auth (Lucia est déprécié).
4. **Responsabilité juridique** : prévoir un avertissement (« vérifiez avec votre expert-comptable ») tant que les cas de référence n'ont pas été validés par un professionnel de la paie.
5. **Hébergement des données** (NIR = donnée sensible) : hébergement en UE, chiffrement au repos, journal d'accès. Décision (BON-83) : web et API sur Scaleway Serverless Containers (Paris). La base est sur Neon (Francfort) avec des données fictives uniquement, puis passe chez Scaleway avant les premières données réelles (`docs/deploy.md`).

## Annexe — Paramètres 2026 vérifiés (2026-12-03)

> Vérifiés sur des sources secondaires concordantes (legisocial, DREETS, éditeurs de paie). Ils doivent être confirmés sur les textes officiels avant la mise en production. **Plusieurs paramètres changent en cours d'année** : le référentiel contient quatre `rate_sets` pour 2026 (01/01, 01/05, 01/06 et 01/12). Mise à jour du 2026-12-08, validée par l'humain : SMIC au 01/12/2026 et plafond du FNAL. **Mayotte est hors périmètre** (décision du 2026-12-09) : elle a son propre SMIC, que le référentiel ne contient pas.

| Paramètre | Valeur | Période |
|---|---|---|
| SMIC horaire brut | 12,02 € | 01/01 → 31/05/2026 |
| SMIC horaire brut | 12,31 € (+2,41 %, arrêté du 22/05/2026) | 01/06 → 30/11/2026 |
| SMIC horaire brut | 12,51 € (JO du 26/11/2026) | à partir du 01/12/2026 |
| SMIC de référence RGDU | 12,02 € (gelé pour 2026) | toute l'année 2026 |
| PMSS | 4 005 € | 2026 |
| Maladie (patronal) | 13 % (taux réduit de 7 % supprimé) | 2026 |
| Allocations familiales (patronal) | 5,25 % (taux réduit de 3,45 % supprimé) | 2026 |
| FNAL (patronal) | 0,10 % sur la rémunération plafonnée à 1 PMSS (moins de 50 salariés) ; 0,50 % sans plafond à partir de 50 salariés, seuil compté seulement après 5 années civiles consécutives à 50 ou plus (lissage de la loi PACTE : un employeur à 50 pour la première fois en 2022 reste à 0,10 % plafonné en 2026 et passe à 0,50 % en 2027 ; une entreprise créée avec au moins 50 salariés applique 0,50 % dès sa création, à confirmer) ; hors cible du produit (1 à 10 salariés) et non modélisé dans le référentiel (sources secondaires : CCI Paris, CAPEB, Tissot, PayFit ; référence officielle : urssaf.fr, page FNAL ; validé le 2026-12-08) | 2026 |
| RGDU ✅ officiel | Tmin 0,0200, Tdelta 0,3781 (FNAL 0,10 %) / 0,3821 (FNAL 0,50 %), P = 1,75, sortie à 3 SMIC, SMIC de référence gelé à 12,02 € (décret 2026-509) | 2026 |
| AGIRC-ARRCO (taux appelés) | T1 7,87 %, T2 21,59 % (inchangés) | 2026 |
| CEG | T1 2,15 % (0,86 % sal. / 1,29 % pat.), T2 2,70 % (1,08 % / 1,62 %) | 2026 |
| CET | 0,35 % sur la totalité, si rémunération > PMSS | 2026 |
| APEC (cadres) | 0,06 % (0,024 % sal. / 0,036 % pat.), assiette plafonnée à 4 PMSS | 2026 |
| Grille du taux neutre PAS | grille 2025 | 01/01 → 30/04/2026 |
| Grille du taux neutre PAS | grille 2025 revalorisée de 0,90 % (0 % < 1 635 €/mois en métropole) | à partir du 01/05/2026 |
