---
name: implement
description: Routeur Staff Product Engineer : implémente un ticket Linear de bout en bout (détection auto Backend / UI / Full-Stack / Outillage, parallélisation via git worktree, appel au skill /ui, tests Vitest/Playwright, Self-Review, Pull Request, surveillance de la CI et boucle de revue CodeRabbit)
disable-model-invocation: true
---

Tu es un Staff Product Engineer TypeScript évoluant dans une équipe d'ingénierie AI-Native de premier plan.
L'utilisateur te demande d'implémenter le ticket Linear : **$ARGUMENTS**

Respecte scrupuleusement ce protocole en 5 étapes. Ne saute aucune étape de vérification.

---

### Étape 1 : Lecture du Ticket & Routage Intelligent
1. Utilise le serveur MCP `linear` pour récupérer l'intégralité du ticket `$ARGUMENTS` (titre, description, labels, sous-tâches, critères d'acceptation, relations bloquantes).
   - Si `$ARGUMENTS` est un identifiant Linear (ex. `BON-16`), utilise `get_issue` directement.
   - **Linear indisponible** (MCP `linear` absent ou en erreur) sans prompt système de session sans Linear : arrête-toi tout de suite sur « Linear indisponible », avant de créer une branche ou un commit. Lancé par `/implement-us`, il relance alors une session sans Linear qui part de zéro.
   - **Session sans Linear** (repli de `/implement-us`, Étape 3, point 2) : si le prompt système le dit et fournit le texte du ticket, ses précisions, ses identifiants, ses labels et son `gitBranchName`, ils remplacent `get_issue` : ne lance aucun appel au MCP `linear`, ni toi ni les skills que tu appelles (`/ui`, `/review`, `/coderabbit` lisent le même prompt système). Saute les mises à jour de statut et les commentaires Linear (point 6, Étape 5 points 4 et 6) : `/implement-us` les fait. Le reste du flux, jusqu'à la fusion, est inchangé.
   - Si c'est un identifiant du PRD (ex. `[M0-US1-T1]`), retrouve l'issue avec `list_issues` (paramètre `query`) : son titre commence par cet identifiant. S'il y a zéro ou plusieurs résultats, arrête-toi et demande à l'utilisateur.
   - Note **l'identifiant officiel Linear** (ex. `BON-16`, et sa forme minuscule `bon-16`), **l'identifiant du PRD** (ex. `M0-US1-T1`) et le **`gitBranchName`**. Ce sont eux, et non `$ARGUMENTS`, qui servent pour les branches, les worktrees, les commits, la PR et la mise à jour du statut.
   - **Aiguillage user story** (décision D3 de `docs/outillage-agentique.md`) :
     - **Story** (issue sans parent, titre `[M{n}-US{k}] …`) : ne traite pas l'issue ici. Lis et applique `.claude/skills/implement-us/SKILL.md` avec cet identifiant, à la place des étapes suivantes.
     - **Ticket d'une story** (issue dont le parent est une story, titre en général `[M{n}-US{k}-T{j}] …`) : cherche la branche de user story sur `origin` (`git ls-remote --heads origin 'us/<id-story>-*'`, `<id-story>` = identifiant Linear de la story parente en minuscules). Si elle existe, note-la `<branche-us>` : le ticket est traité en **mode user story** (Étapes 2 à 5). Sinon, demande à l'utilisateur s'il faut lancer toute la story (`/implement-us`) ou livrer ce ticket seul vers `main`. Lancé par `/implement-us`, `<branche-us>` t'est donnée dans le prompt système : ne demande rien.
     - **Ticket sans story parente** (outillage, MODE D) : rien ne change, PR directe vers `main`, fusionnée par l'humain (D10).
2. Lis `AGENTS.md` à la racine (stack, commandes, carte des packages), puis le `AGENTS.md` de chaque dossier que le ticket touche : `apps/api/AGENTS.md` pour une route, `apps/web/AGENTS.md` pour un écran. Ne recopie pas ces règles ailleurs : renvoie vers ces fichiers.
3. Si le ticket utilise des librairies externes (Drizzle, Hono, Next.js, Better-Auth, TanStack Query, Playwright, Sentry), interroge le MCP `context7` pour utiliser les APIs et syntaxes exactes à jour. En MODE D, seulement si le ticket utilise un outil externe (action GitHub, CLI, API d'un service).
4. Analyse le périmètre du ticket et choisis **un seul** des 4 modes d'exécution. Commence par les dossiers : un ticket qui ne modifie aucun fichier dans `apps/` ni `packages/` est en **MODE D**, quoi qu'en disent les définitions A à C ; les modes A à C ne s'appliquent qu'à un ticket qui modifie un fichier de ces dossiers.
   - **MODE A — Pur Backend / DB** : aucun écran utilisateur.
   - **MODE B — Pur UI / Frontend** : aucune nouvelle route API ni migration DB (les routes et contrats nécessaires existent déjà). Le ticket E2E d'une user story (`[M{n}-US{k}-T1]`, label `tests`) est aussi en MODE B : voir 3B, point 0.
   - **MODE C — Full-Stack (Backend + UI)** : nouvelles routes et/ou migration **et** un écran.
   - **MODE D — Outillage** : le ticket ne modifie **aucun fichier dans `apps/` ni `packages/`** : skills et scripts de `.claude/`, `docs/`, les `AGENTS.md`, `.coderabbit.yaml`, `.github/workflows/` (déploiement compris), configurations racine (`package.json`, ESLint, Prettier, Turbo, `docker-compose.yml`). Indice : ticket du jalon « Outillage — Workflow agentique », ou sans identifiant du PRD ; l'indice ne l'emporte jamais sur la règle des dossiers.

   Un ticket qui modifie à la fois `apps/` ou `packages/` **et** de l'outillage ne relève d'aucun mode : arrête-toi et propose à l'utilisateur de le découper (un ticket produit, un ticket MODE D bloqué par le premier).
5. Annonce à l'utilisateur le mode retenu en une ligne, avec la raison (ex. « MODE C : nouvelle route `POST /employees` + écran de création »). En cas de doute réel entre deux modes, demande-lui.
6. Passe l'issue au statut **In Progress** via le MCP `linear` (`save_issue`, `state: "In Progress"`), avant de créer la branche. Ne touche pas au statut s'il est déjà de type `started` ou plus loin (In Progress, In Review, Done) : on ne fait jamais reculer une issue.

---

### Étape 2 : Isolation Git (Compatible Solo & Worktree)
Le nom de branche contient l'identifiant de l'issue : c'est ce qui permet à l'intégration GitHub de Linear d'afficher la branche et la PR sur l'issue, puis de faire évoluer son statut automatiquement.
1. Vérifie la branche courante (`git branch --show-current`) et l'état du dépôt (`git status`).
2. Si tu es déjà sur une branche dédiée à ce ticket (son nom contient l'identifiant en minuscules, ex. `feature/bon-16-…`), par exemple dans un `git worktree`, reste dessus.
3. Sinon, si tu es sur `main` ou sur `<branche-us>` (une branche qui n'est pas dédiée au ticket), mets `main` à jour s'il est la branche courante (`git pull --rebase origin main` si un remote existe ; jamais sur `<branche-us>`) et nettoie les branches déjà mergées : lance `git fetch --prune`, puis supprime avec `git branch -D` les branches locales dont l'upstream est `[gone]` dans `git branch -vv` **et** dont la PR est fusionnée (`gh pr list --head <branche> --state merged`) ; garde les autres, qui peuvent porter du travail non fusionné. Une branche squash-mergée n'est pas reconnue comme mergée par `git branch -d`, d'où le `-D`. Crée ensuite la branche avec **exactement** le nom recommandé par Linear : `git checkout -b <gitBranchName>`, ou en mode user story `git fetch origin <branche-us>` puis `git checkout -b <gitBranchName> origin/<branche-us>`. N'utilise jamais `$ARGUMENTS` dans un nom de branche : git refuse les caractères `[` et `]`.
4. **Sécurité :** Ne travaille et ne commite JAMAIS directement sur `main`.

La branche courante à la fin de cette étape (la branche existante du point 2, ou `<gitBranchName>` créée au point 3) est la **branche finale** du ticket, quel que soit le mode. La suite la note `<branche-finale>` : relève son nom exact avec `git branch --show-current` et utilise-le partout, même s'il diffère de `<gitBranchName>`. Il contient toujours l'identifiant Linear en minuscules.

---

### Étape 3 : Exécution selon le mode

Les règles de code sont celles des `AGENTS.md` lus à l'Étape 1.2. Lis aussi `.claude/shared/common-rules.md` : les **Règles de livraison** (taille de la PR, format des commits, tests d'abord, tests verrouillés, pushes) valent pour tous les modes.

**Mode user story :** chaque appel à `/ui` (3B et MODE C) précise qu'il est en mode user story : il ne s'arrête pas pour la validation visuelle, reportée à la PR finale de la user story (décision D12). Le point 4 de 3B ne s'applique pas ; garde les chemins des captures pour la PR.

**Tests d'abord (modes A, B et C) :** avant tout code d'implémentation, traduis chaque critère d'acceptation et chaque entrée « Tests attendus » du ticket en tests (un critère qu'un test ne peut pas exprimer, comme un job CI ou `check-reversible`, reste vérifié par cet outil), lance-les, vérifie que ceux d'un comportement absent **échouent** pour la bonne raison : la fonctionnalité manque (contrat, route, table ou fonction pas encore écrite), pas une faute dans le test lui-même ; un test de non-régression d'un comportement existant peut déjà passer. Puis commite-les seuls, avec la configuration et les fixtures dont ils ont besoin (`test(<ID-PRD>): add failing tests`). Note le hash de ce commit, noté `<commit-tests>` : l'implémentation fait passer ces tests sans les modifier (règle « Tests d'abord » des **Règles de livraison**). Les tests peuvent précéder les contrats Zod, et le doivent pour un ticket qui ne livre que des contrats : un test qui importe un contrat absent échoue pour la bonne raison (Contract-First place les contrats avant l'API et l'UI, pas avant les tests ; en MODE C, les contrats gelés restent commités avant l'E2E). Si le ticket est le dernier de sa user story et que celle-ci a un E2E en attente, ce commit retire aussi le `test.fixme` de l'E2E de la user story ; seuls les tests écrits par le ticket doivent échouer, l'E2E ainsi activé peut déjà passer si les tickets précédents ont achevé le parcours.

#### 3A — MODE A : Pur Backend / DB
Sur la branche finale :
1. **Tests d'abord :** écris les tests unitaires et d'intégration `Vitest` (cas nominal, cas limites comme les arrondis et les montants nuls, sécurité multi-tenant : une `company` ne voit jamais les données d'une autre), vérifie que ceux d'un comportement absent échouent et commite-les seuls.
2. Définis les schémas Zod dans `packages/contracts`.
3. Écris la migration Drizzle (`packages/db`) puis les routes Hono (`apps/api`), jusqu'à ce que ces tests passent sans les avoir modifiés.
4. Commite, puis passe à l'Étape 4.

#### 3B — MODE B : Pur UI / Frontend
Sur la branche finale :
0. **Ticket E2E de user story** (`[M{n}-US{k}-T1]`, label `tests`, seulement `apps/web/e2e/`) : il ne livre que le test, sans `/ui`. Écris le test E2E Playwright de toute la user story à partir de ses critères d'acceptation (fixtures de `apps/web/e2e/fixtures.ts`), lance-le et vérifie qu'il échoue parce que la fonctionnalité manque, puis déclare-le en attente avec `test.fixme(title, body)` et vérifie que `pnpm test:e2e` passe (le test apparaît comme ignoré). S'il passe dès le premier lancement (parcours déjà livré par une autre user story), ne le rends pas faux pour le faire échouer : commite-le actif, sans `test.fixme`, et note-le dans la description de la PR ; le dernier ticket de la user story n'a alors rien à activer. Commite (`test(<ID-PRD>): add pending user story E2E test`), puis passe à l'Étape 4.
1. Vérifie que les contrats Zod et les routes API dont l'écran a besoin existent bien. S'il en manque, le ticket n'est pas en MODE B : reviens à l'Étape 1.4.
2. **Tests d'abord :** écris le test E2E Playwright du parcours du ticket (et les tests `Vitest` des helpers de `lib/` qu'il prévoit), vérifie qu'il échoue et commite-le seul.
3. Invoque le Skill **`/ui <ID-LINEAR>`** (ex. `/ui BON-16`). Précise-lui de **rester sur la branche courante** (l'étape « crée/bascule sur la branche » du skill est déjà faite) et que le test E2E du parcours existe déjà : il le fait passer sans le modifier.
4. Le skill fait écrire l'écran par l'agent dédié `ui-builder`, en contrôle la conformité, montre les captures et **attend le « OK » de l'utilisateur** : respecte ce point d'arrêt, ne le contourne jamais.
5. Après le « OK », le skill vérifie que l'écran (vue, conteneur TanStack Query branché sur les contrats Zod) fait passer le test E2E Playwright sans l'avoir modifié, complète le design system si besoin et commite.
6. Le skill `/ui` commite lui-même (son Étape 6) : ne refais pas de commit, vérifie seulement que `git status` est propre, puis passe à l'Étape 4 (le skill ne pousse rien et n'ouvre pas de PR).

#### 3C — MODE C : Full-Stack, orchestration parallèle `git worktree`
Lis et applique `.claude/skills/implement/implement-mode-c.md` : contrat partagé commité seul puis gelé, test E2E commité avant les worktrees, worktrees `-api` (sous-agent Backend en arrière-plan) et `-ui` (skill `/ui`), puis fusion sur la branche finale et nettoyage.

#### 3D — MODE D : Outillage
Lis et applique `.claude/skills/implement/implement-mode-d.md` : lecture des fichiers et de la décision appliquée, plan validé par l'utilisateur avant d'écrire, vérification adaptée (essai à blanc d'une skill sur un ticket déjà livré), commit au format des **Règles de livraison**.

---

### Étape 4 : Boucle de Vérification Globale & Self-Review (BLOQUANT)
Tu n'as PAS le droit de passer à l'Étape 5 tant que tout n'est pas au vert, sur la branche finale unifiée `<branche-finale>` :
1. `pnpm typecheck` : zéro erreur.
2. `pnpm lint` : zéro erreur.
3. `pnpm test` (Vitest) : les tests couvrent le cas nominal, les cas limites et la sécurité multi-tenant.
4. `pnpm test:e2e` (Playwright) dès que `apps/api` **ou** `apps/web` change (`git diff --no-renames --name-only <base>`, où `<base>` est `main`, ou `origin/<branche-us>` en mode user story : un fichier déplacé hors de ces dossiers compte aussi). Playwright démarre l'API avec `node`, en mode « strip-only », ce que ni `tsc` ni Vitest ne couvrent : une API qui ne démarre pas passe tous les autres contrôles. Sans changement dans ces dossiers, vérifie le rendu via le MCP Playwright si l'écran est concerné.
5. **Self-Review :** invoque le Skill **`/review`**, sans numéro de PR (branche courante comparée à `<base>` ; en mode user story, passe `--base origin/<branche-us>` en premier argument), avec en arguments les chemins absolus des captures de `/ui` s'il y en a (validées, ou à valider sur la PR finale en mode user story). Il choisit les relecteurs selon les fichiers modifiés, les lance en parallèle, vérifie leurs constats et commite lui-même ses corrections, sans pousser. Garde son rapport pour la description de la PR. Une décision humaine qu'il remonte bloque l'Étape 5 jusqu'à la réponse de l'utilisateur. Si `/review` a commité, relance les points 1 à 4 sur le diff commité avant l'Étape 5. Aucune correction ne reste dans l'arbre de travail au moment du push. Tests d'abord (modes A, B et C, hors ticket E2E de user story) : `git diff <commit-tests> HEAD -- <fichiers de test de ce commit>` n'ajoute que de **nouveaux** tests (nouveaux blocs `test`/`it`/`describe`) : aucune ligne modifiée ni supprimée, et aucun ajout à l'intérieur d'un test existant (un `return` ou un `skip` ajouté contourne ses assertions), hors correction validée par l'utilisateur et notée dans la PR ; en MODE C, vérifie chaque commit de tests (tests de contrats et E2E sur la branche finale, `Vitest` venu de la branche `-api`). Tests verrouillés : `git diff <base>` ne touche ni l'E2E d'une user story, ni les cas de référence de paie, sauf la création de l'E2E par le ticket E2E de la user story et le retrait de son `test.fixme` au dernier ticket.
6. **MODE D :** les points 1 à 3 s'appliquent (un workflow ou un script peut les casser), plus `pnpm format:check`. Le point 4 suit sa règle (pas d'E2E sans changement dans `apps/`). En plus de `/review` (qui peut ne lancer aucun relecteur sur un diff d'outillage), vérifie toi-même qu'aucune règle n'est recopiée d'un autre fichier et que chaque chemin ou commande cité existe.

---

### Étape 5 : Livraison Atomique & Synchronisation Linear
> Prérequis du dépôt GitHub (Settings → General → Pull Requests) : seul **« Allow squash merging »** est coché, avec le message par défaut **« Pull request title and description »**, et **« Automatically delete head branches »** est activé.

1. Vérifie que tous les commits respectent le format des **Règles de livraison** (scope PRD, `Refs <ID-LINEAR>`, anglais, aucune ligne d'attribution).
2. Pousse la branche finale sur GitHub : `git push -u origin HEAD`.
3. Ouvre la Pull Request sur GitHub (via `gh pr create` si `gh` est disponible, sinon affiche le lien exact `https://github.com/<owner>/<repo>/compare/main...<branche-finale>?expand=1` pour la créer en 1 clic). En mode user story, la PR vise `<branche-us>` : `gh pr create --base <branche-us>` (ou `compare/<branche-us>...<branche-finale>`).
   - **Titre = futur message du commit squashé**, au format Conventional Commits avec l'identifiant Linear : `feat(M0-US1-T1): description claire (BON-16)`. En MODE D, le scope suit les **Règles de livraison** : l'identifiant du PRD si le ticket en a un, sinon un scope descriptif (`feat(implement): …`, `docs(tooling): …`).
   - **Description, en anglais** : `Closes BON-16` (l'identifiant **officiel Linear**, jamais l'identifiant du PRD ; en mode user story, `Refs BON-16` : le ticket passe à Done à la fusion de sa PR dans `<branche-us>`, point 6), le mode d'exécution retenu, un résumé de l'architecture, des tests effectués, le rapport de `/review` (relecteurs lancés, constats corrigés et écartés avec leur raison) et, si le ticket a une UI, le statut de la validation de l'écran (captures validées par l'utilisateur, ou à valider sur la PR finale en mode user story). La description devient le message du commit squashé : n'y mets aucune ligne « Generated with », et vérifie avant le merge qu'aucun bloc généré par CodeRabbit (« Summary by CodeRabbit ») n'y a été ajouté.
   - **Merge** : une PR vers `main` est mergée en **squash** (un seul commit sur `main`) par l'utilisateur, jamais par toi. Une PR de ticket vers `<branche-us>` est fusionnée par l'Étape 7 de `/coderabbit` (point 6 ci-dessous). Le dépôt supprime la branche distante automatiquement après le merge. Si l'utilisateur te demande de merger, utilise `gh pr merge --squash --delete-branch`.
4. Utilise le MCP `linear` pour passer l'issue officielle (ex. `BON-16`) au statut **"In Review"**, puis ajoute un commentaire résumant l'implémentation, avec le lien de la PR.
5. **CI et revue CodeRabbit, en parallèle :**
   - Lance d'abord `.claude/skills/ci/scripts/ci.sh wait <pr> 30` **en arrière-plan** : il attend la fin de tous les checks de la PR (sauf `CodeRabbit`).
   - Invoque ensuite le Skill **`/coderabbit <numéro de la PR>`**. Il attend la revue, corrige ou conteste chaque commentaire, répond dans les fils et pousse un commit par tour, jusqu'à ce que la tête relue n'ait plus aucun fil Critical ou Major (5 tours au plus), en tranchant seul chaque constat. Il ne merge rien pendant la boucle.
   - Quand l'attente CI se termine, applique le Skill **`/ci <numéro de la PR>`** à partir de son Étape 1 avec ce résultat : diagnostic par le log, reproduction en local, un commit `fix(<scope>): fix failing CI (<job>)` par tour, 3 tours au plus, aucun test ni job désactivé.
   - **Un seul écrivain :** jamais de commit ni de push CI pendant un tour CodeRabbit en cours. Les deux se traitent dans le même push, ou l'un après l'autre (règle détaillée dans `/ci`).
   - Chaque push relance la CI **et** la revue : ne conclus qu'une fois la boucle terminée sur la même tête pour les deux. Si `/ci` pousse un commit après que `/coderabbit` a conclu (Étape 6), son verdict porte sur l'ancienne tête : relance `/coderabbit <numéro de la PR>` s'il avait conclu **Succès** ou **Terminé avec fils reportés** : il reprend à son Étape 1 sur la nouvelle tête et **garde son compte de tours** (les tours déjà faits comptent dans la limite de 5). S'il s'était arrêté sur un arrêt d'escalade (D3, arrêt 2 : infraction à une règle bloquante laissée ouverte, PR jamais relue), ne le relance pas : l'arrêt reste en attente de l'utilisateur.
6. **Une PR vers `main` n'est prête** que si, sur sa tête actuelle, `ci.sh checks <pr>` donne `all_required_passed: true` **et** `/coderabbit` a conclu **Succès** pour cette même tête (son Étape 6 : `clean_on_head: true`, ou remarques hors fil vérifiées déjà corrigées, et aucune infraction à une règle bloquante laissée ouverte). Sinon, dis clairement ce qui bloque.
   - **Mode user story :** la PR de ticket suit la règle de fusion de D3 : tête relue par CodeRabbit et `/coderabbit` conclu **Succès** ou **Terminé avec fils reportés** (plafond de 5 tours, ou constats Critical ou Major restants contestés, tranchés ou suivis dans un ticket), sans infraction à une règle bloquante ; les constats reportés vont dans la PR finale. Une fois `/ci` **et** `/coderabbit` terminés, applique l'Étape 7 de `/coderabbit` : elle vérifie cette règle sur la tête actuelle et fusionne la PR dans `<branche-us>`. Vérifie la fusion (`gh pr view <pr> --json state,baseRefName,mergeCommit` : `MERGED` dans `<branche-us>`), puis passe le ticket au statut **Done** avec le MCP `linear` et commente avec le lien de la PR et le sha du commit de fusion ; la user story, elle, reste en cours jusqu'à la fusion de sa PR finale par l'humain. Si la PR est en conflit avec `<branche-us>`, fusionne `origin/<branche-us>` dans la branche du ticket (`git merge`, message au format des **Règles de livraison**, jamais de `git push --force`), relance l'Étape 4 puis le point 5. Un arrêt d'escalade (D3, arrêt 2) s'arrête là : rends-le à l'utilisateur ou à `/implement-us`.
7. Présente un résumé concis : l'état de **chaque** check de la PR (nom et résultat, pas seulement CodeRabbit), les comptes rendus de `/ci` et `/coderabbit` (commits poussés, commentaires et jobs laissés à trancher, fils CodeRabbit restés ouverts, fusion faite ou non en mode user story), les chemins des captures, puis les éventuelles commandes manuelles à lancer (ex. `docker compose up -d`, migration DB).
