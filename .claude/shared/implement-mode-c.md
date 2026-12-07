# `/implement` — MODE C : Full-Stack, orchestration parallèle `git worktree`

À lire seulement quand `/implement` a retenu le MODE C. Les notations (`<branche-finale>`, `<ID-PRD>`, `<ID-LINEAR>`, `<id-linear>`) sont celles de `/implement`. Les règles de code sont dans les `AGENTS.md`, les **Règles de livraison** (dont « Tests d'abord ») dans `.claude/shared/common-rules.md`.

1. **Contrat partagé, sur la branche finale :**
   - **Tests d'abord :** si le ticket ajoute des validations Zod, écris d'abord leurs tests dans `packages/contracts`, vérifie qu'ils échouent parce que la validation manque (schéma absent, ou schéma existant qui accepte encore la valeur invalide), et commite-les seuls (`test(<ID-PRD>): add failing contract tests` + `Refs <ID-LINEAR>`).
   - Écris et valide les schémas Zod partagés dans `packages/contracts` (`pnpm typecheck` au vert), jusqu'à ce que ces tests passent sans les modifier.
   - Commite-les seuls : `feat(<ID-PRD>): add shared contracts` + `Refs <ID-LINEAR>`. Le Backend et l'UI partagent ainsi exactement les mêmes types dès le départ.
   - Ces contrats sont **gelés** pendant la phase parallèle : aucun des deux worktrees ne modifie `packages/contracts`. Si un changement de contrat s'avère nécessaire, interromps **les deux** côtés, même si un seul est concerné : arrête le sous-agent Backend (`TaskStop`) et suspends le travail Frontend. Commite le travail en cours de chaque worktree sur sa branche (format des **Règles de livraison**) pour qu'aucune modification non commitée ne bloque le rebase. Fais ensuite le changement de contrat sur la branche finale, vérifie `pnpm typecheck` et **commite-le** (`feat(<ID-PRD>): update shared contracts` + `Refs <ID-LINEAR>`) : un rebase ne voit que les commits, pas les modifications non commitées. Rebase alors les deux worktrees sur ce commit (`git -C ../payli-<id-linear>-api rebase <branche-finale>`, idem pour `-ui`) et vérifie `pnpm typecheck` dans chacun. Reprends enfin : relance le sous-agent Backend avec un prompt complet qui décrit le nouveau contrat et le travail déjà commité.
2. **Test E2E d'abord, sur la branche finale :** écris le test E2E Playwright du parcours du ticket à partir de ses critères d'acceptation (et, si c'est le dernier ticket de la user story, retire le `test.fixme` de l'E2E de la user story). Lance `pnpm test:e2e` : le test du ticket doit échouer, puisque ni la route ni l'écran n'existent (l'E2E de la user story activé peut, lui, déjà passer). Commite-les seuls (`test(<ID-PRD>): add failing E2E test` + `Refs <ID-LINEAR>`) : les deux worktrees partent de ce commit, et aucun ne le modifie.
3. **Création des 2 worktrees isolés**, depuis la branche finale (`<id-linear>` = identifiant en minuscules, ex. `bon-16`) :
   ```bash
   git worktree add ../payli-<id-linear>-api -b <branche-finale>-api
   git worktree add ../payli-<id-linear>-ui -b <branche-finale>-ui
   pnpm --dir ../payli-<id-linear>-api install --frozen-lockfile
   pnpm --dir ../payli-<id-linear>-ui install --frozen-lockfile
   ```
   Copie aussi les fichiers `.env` non versionnés nécessaires (ex. `V0_API_KEY` pour le worktree UI) : un worktree ne les reçoit pas automatiquement.
4. **Exécution parallèle :**
   - **Agent Backend, en arrière-plan dans `../payli-<id-linear>-api` :** lance un sous-agent avec l'outil `Agent` (`general-purpose`, en arrière-plan). Il démarre sans contexte : son prompt doit contenir le chemin absolu du worktree, le nom de sa branche, le contenu complet du ticket (critères d'acceptation compris), les contrats Zod commités et le contenu de `AGENTS.md` (racine), de `apps/api/AGENTS.md` et de `.claude/shared/common-rules.md` (un sous-agent ne charge pas forcément les fichiers d'instructions du dépôt). Sa mission, tests d'abord : écrire les tests `Vitest` à partir des critères d'acceptation (cas nominal, cas limites, sécurité multi-tenant), vérifier que ceux d'un comportement absent échouent (un test de non-régression peut déjà passer) et les commiter seuls (`test(<ID-PRD>): add failing tests` + `Refs <ID-LINEAR>`) ; puis schéma Drizzle et migration (`packages/db`), routes Hono (`apps/api`), règles FinTech déterministes, jusqu'à ce que ces tests passent **sans les modifier** (s'il en juge un faux, il s'arrête et le signale dans son rapport) ; enfin `pnpm typecheck && pnpm lint && pnpm test` au vert et commit sur `<branche-finale>-api`. Il ne modifie pas le test E2E du point 2. Il ne touche ni `apps/web` ni `packages/contracts`, ne pousse rien et n'ouvre pas de PR.
   - **Agent Frontend, au premier plan dans `../payli-<id-linear>-ui` :** travaille dans ce worktree (chemins absolus, ou `cd` dedans) et invoque explicitement le Skill **`/ui <ID-LINEAR>`**, en lui précisant de rester sur la branche `<branche-finale>-ui`. Le skill génère l'interface via `v0`, ouvre l'aperçu dans le navigateur et **attend le « OK » de l'utilisateur**, puis branche les hooks TanStack Query sur les contrats Zod. Précise-lui que le test E2E du parcours existe déjà (point 2) : il ne le réécrit pas. Précise-lui aussi qu'il est en **MODE C** : il n'exécute pas `pnpm test:e2e`, car Playwright démarre l'API depuis `apps/api` du même worktree, où la route backend n'existe pas encore. Ce test tourne à l'Étape 4 de `/implement`, sur la branche finale fusionnée. Le frontend ne touche ni `apps/api`, ni `packages/db`, ni `packages/contracts`. Le skill `/ui` commite lui-même sur `<branche-finale>-ui` (son Étape 6) : vérifie seulement que `git status` y est propre.
   - Tu seras notifié quand le sous-agent Backend aura fini : n'invente jamais son résultat et ne le relance pas entre-temps. Relis son rapport et son `git diff` avant la fusion.
5. **Fusion & nettoyage**, une fois que l'agent Backend ET le skill `/ui` ont terminé, avec `pnpm typecheck && pnpm lint && pnpm test` au vert dans chaque worktree. Les tests E2E du parcours ne sont pas exigés ici : ils tournent après la fusion, à l'Étape 4 de `/implement`.
   - Reviens dans le dossier racine, sur la branche finale `<branche-finale>`.
   - Fusionne les deux branches avec des messages au format des **Règles de livraison** (le message par défaut de `git merge` n'a ni scope PRD ni `Refs`) :
     ```bash
     git merge --no-ff <branche-finale>-api -m "chore(<ID-PRD>): merge backend work" -m "Refs <ID-LINEAR>"
     git merge --no-ff <branche-finale>-ui -m "chore(<ID-PRD>): merge frontend work" -m "Refs <ID-LINEAR>"
     ```
     En cas de conflit, résous-le en respectant les contrats gelés, puis termine la fusion avec `git commit --no-edit` (le message passé par `-m` est conservé).
   - Supprime les worktrees et branches temporaires (`-d`, pas `-D` : elles viennent d'être fusionnées) :
     ```bash
     git worktree remove ../payli-<id-linear>-api
     git worktree remove ../payli-<id-linear>-ui
     git branch -d <branche-finale>-api <branche-finale>-ui
     ```
   - Ces branches temporaires ne sont jamais poussées : seule la branche finale part sur GitHub.
