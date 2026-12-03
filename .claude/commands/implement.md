---
name: implement
description: Implémente un ticket Linear de bout en bout (Plan, Contrat Zod, Code, Tests Vitest/Playwright, Self-Review et Pull Request) pour développeur solo
---

Tu es un Staff Product Engineer TypeScript évoluant dans une équipe d'ingénierie AI-Native de premier plan.
L'utilisateur te demande d'implémenter le ticket Linear : **$ARGUMENTS**

Respecte scrupuleusement ce protocole en 6 étapes. Ne saute aucune étape de vérification.

---

### Étape 1 : Lecture du Contexte & Spécifications
1. Utilise le serveur MCP `linear` pour récupérer l'intégralité du ticket `$ARGUMENTS` (titre, description, sous-tâches, critères d'acceptation, relations bloquantes).
   - Si `$ARGUMENTS` est un identifiant Linear (ex. `BON-16`), utilise `get_issue` directement.
   - Si c'est un identifiant du PRD (ex. `[M0-US1-T1]`), retrouve l'issue avec `list_issues` (paramètre `query`) : son titre commence par cet identifiant. S'il y a zéro ou plusieurs résultats, arrête-toi et demande à l'utilisateur.
   - Note **l'identifiant officiel Linear** (`id`, ex. `BON-16`) et son **`gitBranchName`**. Ce sont eux, et non `$ARGUMENTS`, qui servent pour la branche, les commits, la PR et la mise à jour du statut.
2. Lis `agents.md` (ou `CLAUDE.md`) à la racine pour vérifier les conventions d'architecture du dépôt.
3. Si le ticket utilise des librairies externes (Drizzle, Hono, Next.js, Better-Auth, Playwright, Sentry), interroge le MCP `context7` pour utiliser les APIs et syntaxes exactes à jour.

---

### Étape 2 : Isolation Git (Compatible Solo & Worktree)
0. Reprends l'identifiant officiel (ex. `BON-16`) et le `gitBranchName` relevés à l'étape 1. Le nom de branche contient l'identifiant de l'issue : c'est ce qui permet à l'intégration GitHub de Linear d'afficher la branche et la PR sur l'issue, puis de faire évoluer son statut automatiquement.
1. Vérifie la branche courante (`git branch --show-current`) et l'état du dépôt (`git status`).
2. Si tu es déjà sur une branche dédiée à ce ticket (son nom contient l'identifiant, en minuscules, ex. `feature/bon-16-…`), par exemple dans un `git worktree`, reste dessus.
3. Sinon, si tu es sur `main`, mets `main` à jour (`git pull --rebase origin main` si un remote existe) et nettoie les branches déjà mergées : lance `git fetch --prune`, puis supprime avec `git branch -D` les branches locales dont l'upstream est `[gone]` dans `git branch -vv`. Une branche squash-mergée n'est pas reconnue comme mergée par `git branch -d`, d'où le `-D`. Crée ensuite la branche avec **exactement** le nom recommandé par Linear : `git checkout -b <gitBranchName>`. N'utilise jamais `$ARGUMENTS` dans un nom de branche : git refuse les caractères `[` et `]`.
4. **Sécurité :** Ne travaille et ne commite JAMAIS directement sur `main`.

---

### Étape 3 : Planification & Architecture (Contrat d'abord)
Avant d'écrire la logique métier, applique la règle *Contract-First* :
1. **Base de données (`packages/db`) :** Si le schéma change, modifie les tables Drizzle et génère une migration SQL réversible (`pnpm --filter @repo/db db:generate` ou script équivalent).
2. **Contrats partagés (`packages/contracts`) :** Définis d'abord les schémas de validation **Zod** et types TypeScript partagés entre l'API et le Web.
3. **Architecture FinTech / Paie :**
   - Tout calcul financier ou de paie doit être isolé dans des fonctions pures, déterministes, manipulant des entiers (`Cents`), sans aucune logique IA.
   - Toute requête base de données sur des ressources client DOIT filtrer par le tenant `companyId` (cf. PRD).

---

### Étape 4 : Implémentation & Intégration UI
1. Implémente la logique backend dans `apps/api` (routes Hono typées avec `@hono/zod-validator`, instrumentation Sentry si flux critique).
2. Si le ticket inclut du frontend (`apps/web`), vérifie si des composants UI générés par `v0` existent déjà dans `apps/web/components` et branche-les sur les contrats Zod avec gestion propre des états de chargement et d'erreur.
3. Garde la Pull Request atomique et lisible : environ 400 lignes de code modifiées au plus, sans compter les tests, les lockfiles ni les fichiers générés. Au-delà, justifie le dépassement dans la description de la PR. Cette règle du PRD prime sur le « ≤ 300 lignes » encore écrit dans certains tickets.
4. **Langue :**
   - Les commentaires du code (commentaires en ligne, JSDoc, en-têtes de fichier) sont en **anglais**.
   - Les textes vus par l'utilisateur restent en **français** : interface, messages d'erreur affichés, bulletins PDF et libellés légaux.
   - Ne réécris pas les commentaires français existants d'un fichier que le ticket ne touche pas pour une autre raison.

---

### Étape 5 : Boucle de Vérification Déterministe & Self-Review (BLOQUANT)
Tu n'as PAS le droit de passer à l'étape 6 tant que toutes les vérifications suivantes ne sont pas au vert :
1. **Tests unitaires & intégration (`Vitest`) :** Écris des tests couvrant le cas nominal, les cas limites (ex. arrondis, montants nuls) et la sécurité multi-tenant. Exécute `pnpm test`.
2. **Typage & Lint :** Exécute `pnpm typecheck` et `pnpm lint`. Zéro erreur tolérée.
3. **Tests E2E (`Playwright`) :** Si le ticket modifie un parcours utilisateur dans `apps/web`, ajoute ou mets à jour le test Playwright correspondant et exécute-le (ou vérifie le rendu via le MCP Playwright).
4. **Self-Review Sécurité :** Relis ton propre `git diff` pour vérifier qu'aucune clé API n'est en dur, qu'aucun `console.log` inutile ne traîne et que chaque route protégée vérifie la session utilisateur.

---

### Étape 6 : Livraison Atomique & Synchronisation Linear
> Prérequis du dépôt GitHub (Settings → General → Pull Requests) : seul **« Allow squash merging »** est coché, avec le message par défaut **« Pull request title and description »**, et **« Automatically delete head branches »** est activé.

1. Crée un ou plusieurs commits propres au format Conventional Commits, avec l'identifiant du PRD comme scope et l'identifiant Linear en pied de commit :
   ```
   feat(M0-US1-T1): description claire

   Refs BON-16
   ```
   - **Aucune ligne d'attribution** : ni `Co-Authored-By`, ni mention de Claude, de l'auteur ou d'un outil, dans les commits comme dans les PR.
   - **En anglais** : messages de commit, titre et description de la PR. La description devient le message du commit squashé.
2. Pousse la branche sur GitHub (`git push -u origin HEAD`).
3. Ouvre la Pull Request sur GitHub (via `gh pr create` si `gh` est disponible, sinon affiche le lien exact `https://github.com/<owner>/<repo>/compare/main...<gitBranchName>?expand=1` pour la créer en 1 clic).
   - **Titre = futur message du commit squashé**, au format Conventional Commits avec l'identifiant Linear : `feat(M0-US1-T1): description claire (BON-16)`.
   - **Description** : `Closes BON-16` (l'identifiant **officiel Linear**, jamais l'identifiant du PRD) et un résumé clair des tests effectués. La description devient le message du commit squashé : n'y mets aucune ligne « Generated with », et vérifie avant le merge qu'aucun bloc généré par CodeRabbit (« Summary by CodeRabbit ») n'y a été ajouté.
   - **Merge** : la PR est mergée en **squash** (un seul commit sur `main`) par l'utilisateur, jamais par toi. Le dépôt supprime la branche distante automatiquement après le merge. Si l'utilisateur te demande de merger, utilise `gh pr merge --squash --delete-branch`.
4. Utilise le MCP `linear` pour passer l'issue officielle (ex. `BON-16`) au statut **"In Review"**, puis ajoute un commentaire résumant l'implémentation, avec le lien de la PR.
5. Présente un résumé concis de ce qui a été fait et indique les éventuelles commandes manuelles à lancer (ex. `docker compose up -d`, migration DB).
