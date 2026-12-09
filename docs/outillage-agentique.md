# Outillage agentique : décisions d'architecture

Ce document fixe comment Payli est livré avec des agents : qui écrit les tests, qui relit, quand un humain intervient. Il complète `AGENTS.md` (règles de code) et `.claude/shared/common-rules.md` (règles de livraison), sans les répéter.

Mise en œuvre : jalon Linear « Outillage — Workflow agentique » (BON-166 à BON-181). Une décision qui change se modifie ici, par PR, avant le code ou les skills qui l'appliquent.

Décisions prises le 2026-12-07.

## Principes

- **Le dépôt est la source de vérité.** Règles, grilles de revue et décisions vivent dans le dépôt, lisibles par n'importe quel agent. Linear suit l'avancement et renvoie ici.
- **Un outil contrôle ce qu'il peut contrôler.** Tout ce qu'une CI, un hook ou un test peut vérifier n'est pas laissé à un prompt.
- **L'humain intervient là où une erreur coûte cher**, pas à chaque étape : le plan et la validation finale d'une user story, les cas de référence de paie, l'outillage.

## Décisions

### D1. Les tests d'abord, dans la même PR

- Un ticket contient ses critères d'acceptation testables et ses tests. Plus de tickets « Tests : … » séparés.
- L'agent écrit les tests, vérifie qu'ils échouent, puis implémente sans les modifier.
- Exception : un ticket E2E par user story, placé **en premier**. Il sert de spec exécutable. Le test est fusionné **en attente** (désactivé), ce qui garde la CI verte. Le dernier ticket de la user story l'active ; à partir de là, il doit passer.

**Pourquoi :** un agent sans test ne sait pas quand il a fini, et un test écrit après décrit le code tel qu'il est, pas tel qu'il devrait être. Ticket : BON-167.

### D2. Séparer celui qui écrit de celui qui vérifie, selon le risque

- **Paie :** séparation stricte. Les cas de référence (bulletins attendus) sont écrits à partir de la réglementation, validés par un humain et verrouillés **avant** l'implémentation. L'agent qui implémente les active, sans pouvoir modifier les valeurs attendues (CODEOWNERS et contrôle CI).
- **Ailleurs :** un seul agent en TDD, puis une revue indépendante.

**Pourquoi :** le risque à éviter est qu'un agent adapte les tests à son code. Séparer partout coûte cher en relais et en contexte perdu, pour peu de gain hors de la paie. Tickets : BON-172, et l'ordre de M3 (BON-46, BON-53 et BON-54 bloquent les tickets de calcul).

### D3. L'unité de travail est la user story, avec des points de contrôle

`/implement-us <US>` livre une user story sur sa propre branche, créée depuis `main` :

- **Une PR par ticket, vers la branche de user story**, jamais vers `main`.
- **Un contexte vierge par ticket :** chaque ticket est traité par un sous-agent neuf ; l'orchestrateur ne garde que le résumé de chaque ticket (PR, commits, constats ouverts).
- **En parallèle si possible :** les tickets sans relation « bloqué par » entre eux et qui ne touchent pas les mêmes fichiers tournent en même temps, chacun dans son worktree. Les tickets de contrats et de migration restent en série.
- **Fusion par l'agent :** une PR de ticket est fusionnée (squash) dans la branche de user story quand la CI est verte, que `/review` est passé et que CodeRabbit a relu la tête de la PR sans laisser de commentaire Critical ou Major ouvert, sauf ceux que la revue sans humain ci-dessous reporte. Son approbation n'est pas exigée : les remarques mineures ne déclenchent pas de tour de revue à elles seules. Les commentaires CodeRabbit restés ouverts sont reportés dans la PR finale.
- **Revue CodeRabbit sans humain :** `/coderabbit` enchaîne les tours (un push par tour) jusqu'à ce que la tête relue n'ait plus de commentaire Critical ou Major ouvert, **5 tours au plus**. L'agent tranche seul : un constat qu'il conteste et que CodeRabbit maintient est revérifié une fois, puis le fil est résolu avec sa justification ; un constat vrai mais hors du ticket devient un ticket Linear créé par l'agent ; un choix ambigu prend l'option la plus prudente compatible avec les règles du dépôt. Au plafond, la PR de ticket est fusionnée quand même et ses commentaires Critical ou Major ouverts sont reportés dans la PR finale, sauf infraction confirmée à une règle bloquante (`path_instructions` de `.coderabbit.yaml`, `AGENTS.md` : NIR ou montant dans un log, filtre `companyId`, secret, migration sans `.down.sql`), qui bloque la fusion et mène à l'arrêt 2. Une PR que CodeRabbit n'a jamais relue (panne, quota) n'est pas fusionnée.
- **Statut des tickets :** un ticket passe en In Review à l'ouverture de sa PR et à Done dès sa fusion dans la branche de user story. La user story reste en cours jusqu'à la fusion de sa PR finale.
- L'E2E de la user story reste en attente pendant ces tickets (D1) : il ne bloque pas la CI d'un ticket intermédiaire et n'est exigé qu'au dernier ticket, puis à l'arrêt 3.

Arrêts obligatoires pour validation humaine :

1. le plan de la user story, au départ. Cet arrêt tranche toute la spec en une fois : valeurs réglementaires vérifiées sur une source officielle, choix de modélisation, ambiguïtés relevées par une relecture de la spec avec les grilles de D4. Les précisions validées sont écrites dans chaque ticket ; aucune validation n'est ajoutée entre deux tickets ;
2. en cas d'ambiguïté dans la spec, de CI rouge après 3 tentatives, d'infraction confirmée à une règle bloquante que la boucle CodeRabbit n'a pas corrigée, de PR jamais relue par CodeRabbit, ou de test verrouillé à modifier ;
3. à la fin : la PR de la branche de user story vers `main`, avec E2E vert, aperçu déployé, captures des écrans et commentaires CodeRabbit restés ouverts. Seul l'humain la fusionne.

**Pourquoi :** lancer chaque ticket à la main fait de l'humain le goulot d'étranglement. Fusionner les tickets dans une branche de user story garde des PR petites et relues, sans rien envoyer en production avant la validation finale : un défaut de contrat ou de migration laissé par un ticket se voit dans la PR finale. Attendre l'approbation de CodeRabbit coûtait 2 à 3 tours de revue d'environ 10 minutes par PR (forfait gratuit), surtout pour des remarques mineures ; CodeRabbit relit en profil `chill`, et ses règles bloquantes (`path_instructions`) s'appliquent quel que soit le profil. Sur M3-US1, une intervention hors arrêts et cinq arrêts 2 venaient tous d'une spec incomplète ou fausse au lancement des tickets : d'où une spec entièrement tranchée à l'arrêt 1. Les arbitrages CodeRabbit (plafond de tours, ping-pong, hors périmètre) ne justifient pas d'attendre l'humain : il les relit tous dans la PR finale, et seules les règles bloquantes coûtent assez cher pour arrêter la livraison. Tickets : BON-174, BON-193, BON-196, BON-197.

### D4. Des relecteurs spécialisés par instructions, pas par modèle

Un relecteur est un modèle généraliste configuré par quatre réglages :

- **instructions :** une grille dans `docs/agents/review-*.md` (code, sécurité, paie, UI, UX), qui rend ses constats au format commun de `docs/agents/review-format.md` ;
- **outils :** lecture seule, sans édition ni push ;
- **contexte :** vierge, avec seulement le diff et la spec ;
- **modèle :** le plus capable pour la paie et la sécurité.

Tickets : BON-168, BON-170.

### D5. Indépendant de l'agent utilisé

- Règles et grilles dans des fichiers neutres (`AGENTS.md`, `docs/agents/`). Les fichiers propres à un outil (`.claude/agents/`, `CLAUDE.md`) sont des adaptateurs minces qui y renvoient.
- Skills au format `SKILL.md`, intégrations par MCP (Linear).
- Orchestration par scripts et CI en mode non interactif.

**Pourquoi :** pouvoir changer d'agent ou en combiner plusieurs sans réécrire le workflow. Ticket : BON-169.

### D6. Lire en parallèle, écrire en série

- `/review` lance en parallèle les relecteurs utiles selon les fichiers modifiés.
- Un agrégateur supprime les doublons et garde seulement les constats prouvés. Trois preuves sont acceptées : une reproduction, un test qui échoue, ou un raisonnement sur le code qui cite `fichier:ligne` et montre le défaut (ex. une requête sans filtre `companyId`). Un constat sans aucune de ces preuves est écarté. En relecture de spec (avant l'arrêt 1, sans code), la preuve est une citation : la phrase du ticket ou de la source officielle en cause ; pour un manque, la règle ou le point de grille qui exige l'information et la section du ticket où elle devrait figurer.
- Un seul agent corrige, en une passe, puis revue de ce qui a changé : 3 tours au maximum.

**Pourquoi :** les relectures sont indépendantes ; les corrections en parallèle entrent en conflit ; sans agrégateur, plusieurs relecteurs produisent surtout du bruit. Ticket : BON-171.

### D7. Revue croisée par un second modèle sur les zones critiques

Paie, `packages/db`, auth et filtre `companyId` sont aussi relus par un autre modèle (ex. Codex), avec les mêmes grilles. Seuls le diff et les fixtures sont envoyés, jamais de données de salarié.

**Pourquoi :** un modèle qui se relit partage ses propres angles morts. Ticket : BON-173.

### D8. Une PR apporte ses preuves

- Captures Playwright (mobile et desktop, clair et sombre) et contrôle d'accessibilité axe, publiés en commentaire.
- Revue UI et UX sur l'aperçu déployé de la PR, d'abord sans bloquer la fusion le temps de mesurer le bruit. Seules les PR vers `main` ont un aperçu, donc cette revue : une PR de ticket vers sa branche de user story n'en a pas, ce qui économise un déploiement et une revue par push (minutes de CI).
- **Interrupteur de l'aperçu :** la variable de dépôt `PREVIEW_ENABLED` à `false` coupe l'aperçu de toutes les PR, et la revue UI et UX avec lui (`docs/deploy.md`). Elle est coupée pour économiser les minutes de CI, jusqu'à ce qu'une branche `develop` ait besoin des aperçus. Aperçu coupé, la validation humaine de la user story (D3, arrêt 3 ; D9) se fait sur les captures E2E de la PR ou en local avec `pnpm dev`.

Tickets : BON-176, BON-177, BON-191.

### D9. Validation humaine à la fin de la user story

- **Rien n'atteint `main` sans un humain :** chaque push sur `main` part en production. L'humain valide une user story entière, sur sa PR finale (D3, arrêt 3).
- **Les tickets d'une user story se fusionnent sans relecture humaine,** dans la branche de user story, aux conditions de D3. Les zones critiques (paie, `packages/db`, auth, filtre `companyId`) sont couvertes par `/review` et la revue croisée (D7), puis relues par l'humain dans la PR finale.
- **Exceptions :** l'outillage (D10) et les cas de référence de paie, validés avant l'implémentation (D2).
- CodeRabbit reste le dernier filet. Son utilité est réévaluée avec les mesures (D11).

**Pourquoi :** l'humain apporte le plus sur une user story complète, testable sur l'aperçu, et le moins sur chaque petit diff déjà relu par trois contrôles. Une politique Claude Approvals a été écartée : elle ne lit ni la CI ni CodeRabbit, et sur ce dépôt (un seul compte avec accès en écriture, sans protection de branche) elle ne pourrait ni exiger un second relecteur ni bloquer une fusion. Ticket : BON-178.

### D10. L'outillage a son propre mode, et se livre en série

- `/implement` a un MODE D « Outillage » : plan validé par un humain avant d'écrire, essai à blanc d'un changement de skill sur un ticket déjà livré.
- Les tickets d'outillage se traitent un par un (ils touchent les mêmes fichiers) et ne sont jamais fusionnés automatiquement : leur PR va directement vers `main`, et seul l'humain la fusionne.
- `/steward` peut remplacer `/ci` et `/coderabbit` : à évaluer sur 3 PR.

Tickets : BON-166, BON-175.

### D11. Boucles automatiques et mesure

- Tri quotidien des erreurs Sentry : un ticket, ou une PR si la correction est petite et hors des zones critiques.
- Veille réglementaire (taux, PASS, SMIC) : une PR de nouvelle version datée du barème, qui passe par les cas de référence.
- Mesure hebdomadaire : délai entre In Progress et merge, interventions humaines par user story, constats CodeRabbit valides par PR, reprises dans les 7 jours. Une mesure de départ est prise avant la mise en place des relecteurs.

Tickets : BON-179, BON-180, BON-181.

### D12. Les écrans sont écrits par un agent UI dédié, pas générés par v0

- `/ui` confie l'écran à un agent dédié (consignes neutres : `docs/agents/build-ui.md` ; adaptateur Claude : `.claude/agents/ui-builder.md`). Il écrit directement dans le dépôt la vue, le conteneur, les textes et le test E2E, à partir de `docs/design-system.md` et des écrans déjà intégrés.
- v0 ne génère plus d'écran. Il reste possible d'y explorer une direction visuelle ; ce qui en est retenu entre dans `docs/design-system.md` avant de servir : les maquettes elles-mêmes ne sont pas versionnées.
- L'utilisateur valide l'écran intégré, sur des captures Playwright (clair et sombre, desktop et mobile) ou avec `pnpm dev`. Lancé seul, `/ui` attend cette validation avant le commit ; dans `/implement-us`, elle se fait sur la PR finale de la user story (D3, arrêt 3), avec l'aperçu déployé.

**Pourquoi :** le code v0 devait être réimporté et corrigé à chaque écran (tokens, Base UI, textes, conteneur), et ses écarts au design system revenaient d'un écran à l'autre. Un agent qui travaille dans le dépôt voit les composants, les écrans voisins et les tests, et ses écarts sont attrapés par `tsc`, ESLint et Playwright avant la validation. Une seule direction artistique, écrite dans le design system, garde les écrans homogènes.

## Ordre de mise en place

1. Phase 0 : BON-166 (MODE D), puis BON-167. BON-181 dès que possible, pour la mesure de départ.
2. Phase 1 : BON-168, BON-169.
3. Phases 2 et 3, en parallèle : BON-170, BON-171 ; BON-172, BON-173. BON-172 avant le premier ticket de calcul de M3.
4. Phase 4 : BON-178, puis BON-174 ; BON-175.
5. Phase 5 : BON-176, BON-177.
6. Phase 6 : BON-179, BON-180.
