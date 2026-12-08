# Grille de revue : code

Relecture de tout diff qui touche `apps/`, `packages/`, `.github/workflows/`, `scripts/deploy/`, le `Dockerfile` ou un `.env.example`. Les règles ne sont pas ici : chaque point renvoie au fichier qui la porte. Format des constats : `docs/agents/review-format.md`.

## À lire

- `AGENTS.md` (racine) et celui de chaque dossier touché : `apps/api/AGENTS.md`, `apps/web/AGENTS.md`.
- `.claude/shared/common-rules.md` (**Règles de livraison** : taille de la PR, tests d'abord, tests verrouillés).
- Le ticket : ses critères d'acceptation et sa liste « Tests attendus ».

## À vérifier

1. **Bugs :** le code fait ce que disent les critères d'acceptation, y compris aux cas limites (vide, zéro, négatif, doublon, concurrence). Une logique manquante ou fausse est un constat, même si les tests passent.
2. **Contract-First** (`AGENTS.md` § Rules) : chaque schéma ou type partagé vient de `packages/contracts` ; une modification d'un schéma existant met à jour l'API et le web dans la même PR.
3. **Tenant** (`AGENTS.md` § Rules, `apps/api/AGENTS.md` § Shape of a route) : chaque requête sur des données client filtre sur le `companyId` de la session, lectures par `id` comprises.
4. **Routes** (`apps/api/AGENTS.md`) : forme de la route de référence, `validate()` sur chaque entrée, réponse typée par `satisfies`, erreurs via `ApiError` et un code du contrat (§ Errors), délai sur chaque appel sortant (§ External calls), syntaxe TypeScript effaçable (§ Runtime).
5. **Écrans** (`apps/web/AGENTS.md` § React / Next) : séparation vue / conteneur, le navigateur n'appelle jamais l'API, TanStack Query et clés de `lib/query-keys.ts`, erreurs traduites par `code`, aucun montant calculé côté web. Le visuel relève de `review-ui.md`.
6. **Base de données** (`AGENTS.md` § Rules, `packages/db`) : tout changement de schéma livre sa migration et son `.down.sql` écrit à la main.
7. **Tests** (`apps/api/AGENTS.md` § Tests, `apps/web/AGENTS.md` § Tests) : chaque critère d'acceptation et chaque entrée « Tests attendus » a son test, ou sa vérification par l'outil quand un test ne peut pas l'exprimer (job CI, `check-reversible` : `.claude/skills/implement/SKILL.md` § Tests d'abord) ; les tests d'abord n'ont pas été modifiés par l'implémentation, hors correction validée par l'utilisateur et notée dans la PR (`.claude/shared/common-rules.md` § Tests d'abord), et aucun test verrouillé n'est touché, hors retrait permis de son `test.fixme` (`.claude/shared/common-rules.md` § Test d'acceptation verrouillé).
8. **Langue** (`AGENTS.md` § Rules) : commentaires en anglais, textes visibles en français.
9. **Déploiement** (`docs/deploy.md` § How a deployment runs, § Rollback) : si le diff touche `.github/workflows/`, le `Dockerfile`, une variable d'environnement ou un script de déploiement, l'ordre de déploiement et le retour arrière restent possibles, et chaque variable nouvelle est déclarée dans chaque environnement qui en a besoin (production, aperçus), comme le décrit `docs/deploy.md`.
10. **Hygiène du diff :** aucun `console.log` de débogage, aucun code mort ou commenté, aucun fichier temporaire (capture, `apps/web/e2e/zz-captures.e2e.ts`), aucun changement hors du périmètre du ticket.

## Hors de cette grille

Données personnelles, session et secrets : `review-security.md`. Calcul de paie : `review-payroll.md`. Rendu visuel : `review-ui.md`. Parcours et textes : `review-ux.md`.
