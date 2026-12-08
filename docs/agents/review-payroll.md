# Grille de revue : paie

Relecture de tout diff qui touche un calcul de paie : `packages/payroll-engine` (créé en M3), le référentiel de taux (`rate_sets`, `rates`, seeds), les montants de `packages/contracts`, ou un cas de référence. Format des constats : `docs/agents/review-format.md`. Un défaut qui peut produire un bulletin faux est **bloquant**.

Cette grille est la seule source des règles de revue propres au moteur de paie. CodeRabbit la lit comme directive de code (`.coderabbit.yaml`, `knowledge_base.code_guidelines`).

## À lire

- `AGENTS.md` (racine) § Rules : calcul pur et déterministe sur des `Cents` entiers, sans logique IA.
- `docs/prd-validated.md` § Conventions (argent, taux, arrondi), § M3 et § Annexe — Paramètres 2026 vérifiés.
- `docs/00-product-vision.md` § 4 (règles métier) et § 8 (logique déterministe et briques IA).
- `packages/contracts/src/money.ts` : `Cents`, `Rate`, `applyRate`, `roundHalfUp`.
- `docs/outillage-agentique.md` D2 : cas de référence verrouillés.

## À vérifier

1. **Fonctions pures :** aucune entrée-sortie dans le moteur (fichier, réseau, base, variable d'environnement, `console`) ; aucun `Date.now()`, `new Date()` sans argument ni `Math.random()` : les dates et les entrées sont passées en paramètre.
2. **Argent :** chaque montant est un `Cents` entier et chaque taux un `Rate` ; aucun montant n'est un flottant ni calculé en flottant. `base × taux` passe par `applyRate`, tout arrondi par `roundHalfUp`.
3. **Référentiel :** aucun taux, plafond (PMSS, SMIC) ni constante légale codé en dur : il vient du jeu de taux (`rate_set`) reçu en entrée. Une valeur nouvelle du référentiel cite sa source et sa période d'effet.
4. **Réglementation :** la règle implémentée correspond à la source citée (assiette, tranche, plafond, proratisation, ordre des calculs) ; un écart avec le PRD ou l'annexe des paramètres est un constat.
5. **Tests au centime :** chaque règle de calcul nouvelle a des tests exacts au centime, avec les cas limites : zéro, montant négatif, demi-centime, très grand montant, passage de tranche ou de plafond, changement de jeu de taux en cours d'année.
6. **Cas de référence :** les valeurs attendues des cas de référence ne sont pas modifiées par un ticket d'implémentation (D2, `.claude/shared/common-rules.md` § Test d'acceptation verrouillé).
7. **Aucune IA dans le calcul :** aucun montant ne vient d'un LLM ; une sortie de LLM passe par un schéma Zod puis par le moteur (`docs/prd-validated.md` § Barrière déterministe et IA).

## Hors de cette grille

Fuite des montants vers les logs ou Sentry : `review-security.md`. Affichage des montants : `review-ui.md`.
