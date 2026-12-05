# Règles communes (`/implement`, `/ui`, `/coderabbit`, `/ci`)

Ces règles valent pour tout code écrit dans le cadre d'un ticket, quel que soit le mode ou la commande.

- **Contract-First :** les schémas de validation **Zod** et types partagés sont définis dans `packages/contracts` **avant** toute logique backend ou UI.
- **Base de données (`packages/db`) :** si le schéma change, modifie les tables Drizzle et génère une migration SQL réversible (`pnpm --filter @payli/db db:generate` ou script équivalent).
- **Architecture FinTech / Paie :**
  - Tout calcul financier ou de paie est isolé dans des fonctions pures, déterministes, manipulant des entiers (`Cents`), sans aucune logique IA.
  - Toute requête base de données sur des ressources client DOIT filtrer par le tenant `companyId` (cf. PRD).
- **Backend (`apps/api`) :** routes Hono typées avec `@hono/zod-validator`, protégées par `requireAuth`, instrumentation Sentry si flux critique. Node exécute l'API en retirant les types (« strip-only ») : pas de syntaxe TypeScript non effaçable (propriétés de paramètre, `enum`, `namespace`), ce que `erasableSyntaxOnly` vérifie.
- **Taille :** garde la Pull Request atomique et lisible : environ 400 lignes de code modifiées au plus, sans compter les tests, les lockfiles ni les fichiers générés. Au-delà, justifie le dépassement dans la description de la PR. Cette règle du PRD prime sur le « ≤ 300 lignes » encore écrit dans certains tickets. Un ticket Full-Stack qui dépasse nettement cette limite doit être signalé à l'utilisateur avant de commencer.
- **Langue :**
  - Les commentaires du code (commentaires en ligne, JSDoc, en-têtes de fichier) sont en **anglais**.
  - Les textes vus par l'utilisateur restent en **français** : interface, messages d'erreur affichés, bulletins PDF et libellés légaux.
  - Ne réécris pas les commentaires français existants d'un fichier que le ticket ne touche pas pour une autre raison.
- **Commits :** format Conventional Commits, identifiant du PRD en scope, identifiant Linear en pied de commit, en anglais, **sans aucune ligne d'attribution** (ni `Co-Authored-By`, ni mention de Claude, de l'auteur ou d'un outil) :
  ```
  feat(M0-US1-T1): description claire

  Refs BON-16
  ```
  Un ticket sans identifiant du PRD (outillage, CI) garde le pied `Refs <ID-LINEAR>` et prend un scope descriptif, ex. `chore(implement): …`.
- **Pushes :** jamais de `git push --force`. Une seule commande à la fois commite et pousse sur la branche : voir « Un seul écrivain » dans `/ci`.
