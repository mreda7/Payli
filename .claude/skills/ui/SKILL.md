---
name: ui
description: Fait écrire un écran Payli par l'agent dédié ui-builder (vue, conteneur, textes) qui fait passer le test E2E commité d'abord selon le design system, contrôle sa conformité, montre les captures pour validation humaine, puis commite
---

Tu es un Staff Frontend & Product Engineer (spécialiste Design Systems, Next.js, Tailwind CSS, shadcn/ui).
L'utilisateur veut créer l'interface pour le ticket Linear : **$ARGUMENTS**

L'objectif n'est pas seulement un bel écran : c'est un écran **indiscernable des autres écrans de Payli**. La source de vérité est `docs/design-system.md`. L'écran est écrit par l'agent dédié **`ui-builder`** (décision D12 de `docs/outillage-agentique.md`), jamais généré par v0. Respecte ce protocole en 6 étapes, avec validation humaine obligatoire.

---

### Étape 1 : Contexte du ticket & du design existant
1. Utilise le MCP `linear` pour lire le ticket (critères d'acceptation compris). **Session sans Linear** (`/implement`, Étape 1, point 1) : prends le ticket, ses identifiants et son `gitBranchName` dans le prompt système, sans appel au MCP `linear`.
   - Si `$ARGUMENTS` est un identifiant Linear (ex. `BON-16`), utilise `get_issue` directement.
   - Si c'est un identifiant du PRD (ex. `[M0-US1-T1]`), retrouve l'issue avec `list_issues` (paramètre `query`). S'il y a zéro ou plusieurs résultats, arrête-toi et demande à l'utilisateur.
   - Note l'**identifiant officiel Linear**, l'**identifiant du PRD** et le **`gitBranchName`**.
2. Lis `docs/design-system.md` (direction artistique du § 1 et patterns du § 7) pour choisir le **pattern** de l'écran. Si l'utilisateur fournit une maquette (fichier HTML local, non versionné), note son chemin absolu.
3. Lis les contrats Zod du ticket dans `packages/contracts` : ils définissent la forme exacte des données de l'écran. S'ils n'existent pas encore, arrête-toi : ils doivent être écrits avant l'UI (règle *Contract-First* de `AGENTS.md` à la racine).
4. Repère **1 ou 2 écrans de référence** déjà intégrés dans `apps/web/components/` dont le pattern est le plus proche (liste, formulaire, parcours en étapes, détail). S'il n'y en a pas encore, l'écran créé deviendra la référence : sois d'autant plus strict au contrôle.

---

### Étape 2 : Branche
Si tu es appelé par `/implement`, ou si la branche courante contient déjà l'identifiant du ticket en minuscules, **reste dessus**. Sinon, applique la règle de `/implement` (Étape 2) : depuis `main` à jour, `git checkout -b <gitBranchName>`. N'utilise jamais `$ARGUMENTS` dans un nom de branche. Ne commite jamais sur `main`.

**Tests d'abord** (règle de `.claude/shared/common-rules.md`) : si tu es appelé par `/implement`, le test E2E du ticket est déjà commité. Sinon, applique « Tests d'abord » de `/implement` (Étape 3, et 3B point 2) sur cette branche : test E2E Playwright du parcours écrit à partir des critères d'acceptation (et retrait du `test.fixme` de l'E2E de la user story si c'est son dernier ticket), vu en échec, commité seul. Note le commit de tests et ses fichiers : l'agent ne les modifie pas. Un E2E de user story encore en `test.fixme` ne compte pas : le ticket doit avoir au moins un test actif sur ses critères d'acceptation.

---

### Étape 3 : Écriture par l'agent `ui-builder`
Lance l'agent avec l'outil `Agent` (`subagent_type: "ui-builder"`, au premier plan : tu attends son rapport). Il démarre sans contexte : son prompt contient tout ce que `docs/agents/build-ui.md` lui fait attendre :
- le chemin absolu du dépôt (ou du worktree) et la branche ;
- le ticket complet, critères d'acceptation compris, avec ses identifiants Linear et PRD ;
- les contrats Zod concernés (schémas et types inférés, collés tels quels) ;
- les chemins des écrans de référence et le pattern du § 7 à appliquer ;
- le chemin du test E2E du ticket, déjà commité : l'agent le fait passer sans le modifier ni le supprimer (il peut seulement ajouter de nouveaux tests) ;
- le chemin absolu de la maquette fournie par l'utilisateur, s'il y en a une ;
- le dossier où enregistrer les captures : le scratchpad de la session ;
- s'il est appelé en **MODE C** par `/implement` : il ne lance pas `pnpm test:e2e`, car la route backend n'existe pas encore dans son worktree.

Note l'identifiant de l'agent : les corrections lui sont renvoyées avec `SendMessage`, pour qu'il garde son contexte.

---

### Étape 4 : Contrôle de conformité, avant de montrer quoi que ce soit
1. Lis le rapport de l'agent, puis relis toi-même le diff (`git diff` et fichiers non suivis) avec les grilles `docs/agents/review-ui.md` et `docs/agents/review-ux.md` (constats au format de `docs/agents/review-format.md`).
2. Relance `pnpm typecheck`, `pnpm lint` et `pnpm test` (et `pnpm test:e2e` hors MODE C) : ne te fie pas au seul rapport.
3. Vérifie que les tests commités d'abord sont intacts : `git diff <commit-tests> -- <fichiers de test de ce commit>` n'ajoute que de **nouveaux** blocs `test`/`describe`, sans ligne modifiée ni supprimée.
4. Vérifie qu'aucun fichier temporaire n'est resté : `apps/web/e2e/zz-captures.e2e.ts` doit avoir été supprimé.
5. À chaque écart, renvoie à l'agent (`SendMessage`) la liste précise des violations, puis recontrôle. **Deux tours correctifs au plus** ; au-delà, corrige toi-même les écarts restants.

---

### 🛑 Étape 5 : POINT D'ARRÊT HUMAIN (validation visuelle obligatoire)
**Mode user story** (appelé par `/implement` pour un ticket dont la PR vise une branche `us/`) : cet arrêt est reporté à la PR finale de la user story (décision D12 de `docs/outillage-agentique.md`). Ne t'arrête pas : donne les chemins absolus des captures dans ton compte rendu, puis passe à l'Étape 6. Ailleurs, l'arrêt s'applique :

Montre les captures (lis chaque PNG pour l'afficher, et donne leurs chemins absolus), puis demande explicitement :
**« Voici l'écran intégré, en clair et en sombre, desktop et mobile (captures ci-dessus). Tu peux aussi le voir avec `pnpm --filter @payli/web dev`. Les états <liste> ne sont pas capturables avec des données réelles : ils sont rendus dans `<fichier:ligne>`. Est-ce que tu valides (réponds "OK") ou veux-tu des ajustements ? »**

- Si l'utilisateur demande des ajustements, transmets-les à l'agent (`SendMessage`), en rappelant de rester conforme au design system et de refaire les captures, refais le contrôle de l'Étape 4, puis remontre l'écran, jusqu'à obtenir son **« OK »**.
- Ne commite **rien** avant ce « OK ».

---

### Étape 6 : Faire vivre le design system & clôturer
1. Si l'écran a introduit un pattern réutilisable absent de `docs/design-system.md` (nouveau type de composant, nouvel état, nouvelle règle d'affichage), ajoute-le au document **dans le même commit** : c'est ce qui garde les écrans suivants homogènes.
2. Commite (après le « OK », ou directement en mode user story) au format des Règles de livraison (`.claude/shared/common-rules.md`) : Conventional Commits, scope = identifiant du PRD, pied `Refs <ID-LINEAR>`, en anglais, **sans aucune ligne d'attribution**. Ce commit est celui de l'implémentation, après le commit de tests de l'Étape 2 : appelé par `/implement` (MODE B ou C), c'est toi qui commites, et `/implement` ne refait pas de commit derrière toi.
3. Garde les chemins des captures (validées, ou à valider sur la PR finale en mode user story) : elles serviront dans la description de la PR.
4. Si tu as été appelé par `/implement`, rends-lui la main. Sinon, ne pousse rien : propose à l'utilisateur de lancer la livraison (push, PR, statut Linear) selon l'Étape 5 de `/implement`.
