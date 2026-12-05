# Payli — Vision produit

> Statut : draft v0.2 — 2026-12-05 (ajout du copilote IA, phase 2, voir `prd-copilot-validated.md`)
> Cible : TPE françaises (1 à 10 salariés), dirigeant non-expert en paie, souvent avec un expert-comptable.

## 1. Problème

Un dirigeant de TPE qui fait sa paie lui-même jongle aujourd'hui entre Excel, le site de l'URSSAF et un modèle Word de bulletin. Il ne sait pas si ses taux sont à jour (SMIC, PMSS, taux AGIRC-ARRCO, prélèvement à la source…), et chaque erreur se paie en régularisations, majorations ou conflits avec ses salariés. Les solutions du marché (PayFit, Silae via le cabinet comptable…) coûtent trop cher ou sont trop complexes pour 1 à 5 salariés.

## 2. Proposition de valeur

**« Ta paie du mois en 10 minutes, juste du premier coup. »**

- Le moteur de calcul est **déterministe, versionné et testé**, et chaque ligne du bulletin est traçable : base × taux = montant, avec la règle source.
- Une **campagne de paie mensuelle** guidée : ouvrir le mois, saisir les variables, vérifier, clôturer.
- Des **bulletins PDF au format clarifié**, conformes au modèle de bulletin simplifié et conservés sans limite de durée.

## 3. Personas

| Persona | Besoin principal |
|---|---|
| **Dirigeant TPE** (admin) | Produire les bulletins vite, sans erreur, sans connaître la technique de paie |
| **Salarié** (lecture, post-MVP) | Accéder à ses bulletins |
| **Expert-comptable** (post-MVP) | Contrôler et exporter les données (journal de paie, DSN) |

## 4. Règles métier françaises structurantes (périmètre MVP)

Toutes les constantes vivent dans un **référentiel de taux versionné par période d'effet** (`valid_from` / `valid_to`). Aucun taux n'est codé en dur dans la logique. Les valeurs ci-dessous sont **à vérifier** contre les sources officielles (URSSAF, AGIRC-ARRCO, BOSS) avant la mise en production.

- **Bases** : salaire brut, Plafond Mensuel de la Sécurité Sociale (PMSS) avec proratisation (entrée ou sortie en cours de mois, temps partiel), tranches T1 (≤ 1 PMSS) et T2 (1 à 8 PMSS).
- **Cotisations salariales** : assurance vieillesse plafonnée et déplafonnée, retraite complémentaire AGIRC-ARRCO (T1/T2 et CEG/CET), CSG déductible, CSG non déductible et CRDS sur 98,25 % du brut (abattement de 1,75 % plafonné à 4 PMSS).
- **Cotisations patronales** : maladie (taux unique en 2026, le taux réduit est supprimé), vieillesse, allocations familiales (taux unique en 2026), AT/MP (taux propre à l'entreprise, saisi), FNAL (taux < 50 salariés), CSA, assurance chômage, AGS, retraite complémentaire, formation professionnelle (< 11 salariés), taxe d'apprentissage, contribution au dialogue social.
- **Réduction générale (RGDU 2026)** : réduction dégressive jusqu'à 3 SMIC, calculée avec un SMIC de référence gelé à sa valeur au 1er janvier. Les paramètres sont dans le référentiel (voir le PRD).
- **Heures supplémentaires** : majorations de 25 % et 50 %, réduction de cotisations salariales et exonération fiscale dans la limite annuelle.
- **Absences** : retenue sur salaire selon la **méthode des heures réelles** (décidé, comme PayFit).
- **Prélèvement à la source (PAS)** : taux personnalisé saisi manuellement, ou à défaut la grille du taux neutre, appliqué au net imposable.
- **Mentions obligatoires du bulletin** : employeur (raison sociale, SIRET, code APE, convention collective), salarié (emploi, classification), période, net à payer avant et après impôt, **montant net social**, total des allègements de cotisations, coût total employeur, mention de conservation sans limite de durée.
- **Arrondis** : montants calculés en **centimes entiers**, taux en décimal exact (pas de `number` flottant), arrondi au centime à chaque ligne.

## 5. Périmètre MVP (les 20 % qui couvrent 80 % des TPE)

### ✅ Dans le MVP
1. **Compte et entreprise** : inscription, création de l'entreprise (SIRET, APE, adresse, IDCC de la convention collective en simple texte, taux AT/MP, effectif), un seul établissement.
2. **Salariés** : CRUD, contrat CDI ou CDD, temps plein ou partiel (heures mensuelles), statut cadre ou non-cadre, salaire de base mensuel, date d'entrée et de sortie, taux PAS.
3. **Référentiel de taux** : données de référence versionnées, alimentées par seed (pas d'interface d'administration).
4. **Moteur de calcul** : package TypeScript pur qui transforme un salarié, une période et des variables en lignes de bulletin, puis en totaux.
5. **Campagne de paie mensuelle** : ouverture du mois → saisie des variables (primes, heures supplémentaires, absences) → aperçu des calculs → clôture qui verrouille la campagne.
6. **Bulletin PDF** au format clarifié, stocké et téléchargeable, avec un historique par salarié.

### 🤖 Phase 2 : copilote IA (PRD : `prd-copilot-validated.md`, M7 → M9)
Un assistant conversationnel, intégré à l'application (panneau latéral et `⌘K`), qui **répond sur les données de l'entreprise et mène les actions à la place du dirigeant**, toujours avec sa confirmation :
- « Combien me coûte la paie de novembre ? », « Pourquoi le net de Paul a baissé ? » → lecture et explication des bulletins, sans aucun calcul fait par le modèle.
- « Ajoute 3 h sup à 25 % pour Paul et une prime de 150 € à Léa » → une **carte d'action** montre l'avant/après calculé par le moteur, le dirigeant confirme, l'API exécute.
- « Ajoute Léa Martin, CDI, 2 400 € brut au 1er janvier » → formulaire prérempli, le NIR est saisi dans un champ sécurisé qui n'est jamais envoyé au modèle.

Le 20/80 du copilote : **lecture + explication + saisie des variables + gestion des salariés**. Hors périmètre de la phase 2 : import de documents (OCR), voix, agents autonomes en arrière-plan, détection proactive d'anomalies, clôture de campagne par l'IA (le copilote prépare, l'humain clôture).

### ❌ Hors MVP (phases suivantes)
- Dépôt de la DSN (envisagé d'abord comme un export, puis via une API)
- Congés payés : acquisition et indemnité (règle du dixième ou du maintien de salaire)
- Arrêts maladie avec IJSS et subrogation, prévoyance, conventions collectives avec grilles et primes spécifiques
- Apprentis, stagiaires, cadres au forfait jours, multi-établissement, mutuelle à options
- Portail salarié, espace expert-comptable, signature et envoi par email
- Sortie du salarié : solde de tout compte, attestation France Travail

## 6. Indicateurs de succès

- Délai de la première paie (de l'inscription au premier PDF) inférieur à 30 minutes
- 100 % des cas de test de référence (bulletins calculés à la main ou avec un simulateur officiel) exacts au centime près
- Clôture d'une campagne de 5 salariés en moins de 10 minutes

## 7. Principes d'architecture

- **Monorepo pnpm** : `apps/api` (Hono), `apps/web` (Next.js + composants v0/shadcn), `packages/contracts` (Zod), `packages/db` (Drizzle + Postgres), `packages/payroll-engine` (TypeScript pur, sans I/O).
- **Contrats d'abord** : les schémas Zod sont partagés entre l'API et l'UI, et les types en sont inférés.
- **Multi-tenant** : `company_id` sur chaque table métier, appliqué au niveau du middleware.
- **Immutabilité** : un bulletin clôturé n'est jamais modifié. Une correction passe par une régularisation sur le mois suivant (post-MVP).
- **Langues** : interface en français pour le MVP, anglais après le MVP. Le socle i18n est en place dès le départ. Le bulletin et les libellés légaux restent en français.
- **Calcul reproductible** : chaque bulletin conserve un snapshot des entrées et la version du référentiel utilisée.

## 8. Logique déterministe et briques IA

| Couche | Nature | Garde-fou |
|---|---|---|
| Moteur de calcul, référentiel, contrôles (SMIC, alertes), PDF | **Déterministe** (MVP) | Vitest au centime près, tests de propriétés, E2E Playwright |
| Exécution des actions (création de salarié, variables, ouverture de campagne) | **Déterministe** : l'API Hono existante, mêmes validations Zod, même scoping tenant | Tests d'API, E2E, idempotence |
| Copilote : compréhension de la demande, choix des outils, extraction des paramètres, rédaction de la réponse | **IA** (phase 2) | Evals Promptfoo bloquantes en CI, sortie de chaque outil validée par Zod, confirmation humaine pour toute écriture |
| Import de variables depuis un document, détection d'anomalies | **IA** (après la phase 2) | Idem |

**Règles d'or du copilote** (invariants testés, non négociables) :
1. **Le modèle ne calcule jamais un montant.** Tout chiffre affiché vient d'un outil (snapshot de bulletin ou aperçu du moteur). Les evals vérifient que chaque montant de la réponse figure dans les résultats d'outils.
2. **Aucune écriture sans confirmation humaine explicite.** Un outil d'écriture crée une *proposition* ; seul le clic « Confirmer » de l'utilisateur déclenche l'appel à l'API.
3. **Le copilote n'a aucun accès privilégié.** Ses outils appellent l'API publique avec la session de l'utilisateur : mêmes droits, même `companyId`, mêmes validations. Le modèle ne fournit jamais l'identifiant d'entreprise.
4. **Minimisation des données.** Le NIR n'est jamais envoyé au modèle (masqué dans les résultats d'outils, saisi hors conversation). Aucun contenu de conversation dans Sentry ni dans les logs.
5. **Les données lues sont des données, pas des instructions** (protection contre l'injection de prompt via un nom, un libellé de prime…).

## 9. Socle qualité et livraison (SDLC)

- **Review** : CodeRabbit sur chaque PR, avec des règles propres au projet.
- **Tests** : Vitest (unitaires et intégration), Playwright (un E2E par parcours utilisateur), Promptfoo (dès qu'un LLM est utilisé).
- **Release** : GitHub Actions pour la CI, les previews par PR et le déploiement en production (hébergement UE). Les migrations sont réversibles.
- **Observabilité** : Sentry (erreurs, tracing distribué, alertes) sur les flux recalcul, clôture et PDF, sans donnée personnelle.
