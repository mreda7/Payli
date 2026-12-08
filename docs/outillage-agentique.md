# Outillage agentique : décisions d'architecture

Ce document fixe comment Payli est livré avec des agents : qui écrit les tests, qui relit, quand un humain intervient. Il complète `AGENTS.md` (règles de code) et `.claude/shared/common-rules.md` (règles de livraison), sans les répéter.

Mise en œuvre : jalon Linear « Outillage — Workflow agentique » (BON-166 à BON-181). Une décision qui change se modifie ici, par PR, avant le code ou les skills qui l'appliquent.

Décisions prises le 2026-12-07.

## Principes

- **Le dépôt est la source de vérité.** Règles, grilles de revue et décisions vivent dans le dépôt, lisibles par n'importe quel agent. Linear suit l'avancement et renvoie ici.
- **Un outil contrôle ce qu'il peut contrôler.** Tout ce qu'une CI, un hook ou un test peut vérifier n'est pas laissé à un prompt.
- **L'humain intervient là où une erreur coûte cher**, pas à chaque étape : spec, contrats, paie, sécurité, outillage.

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

`/implement-us <US>` enchaîne les tickets d'une user story, une PR par ticket (PR empilées), CI et revue au vert avant le ticket suivant. L'E2E de la user story reste en attente pendant ces tickets (D1) : il ne bloque pas la CI d'un ticket intermédiaire et n'est exigé qu'au dernier ticket, puis à l'arrêt 5.

Arrêts obligatoires pour validation humaine :

1. le plan de la user story, au départ ;
2. après un ticket de contrats (`packages/contracts`) ou de migration ;
3. sur tout ticket qui touche le calcul de paie ;
4. en cas d'ambiguïté dans la spec, de CI rouge après 3 tentatives, ou de test verrouillé à modifier ;
5. à la fin : E2E vert et aperçu déployé, avant la fusion.

**Pourquoi :** lancer chaque ticket à la main fait de l'humain le goulot d'étranglement ; livrer toute une user story sans contrôle laisse une erreur de contrat se propager. Ticket : BON-174.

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
- Un agrégateur supprime les doublons et garde seulement les constats prouvés. Trois preuves sont acceptées : une reproduction, un test qui échoue, ou un raisonnement sur le code qui cite `fichier:ligne` et montre le défaut (ex. une requête sans filtre `companyId`). Un constat sans aucune de ces preuves est écarté.
- Un seul agent corrige, en une passe, puis revue de ce qui a changé : 3 tours au maximum.

**Pourquoi :** les relectures sont indépendantes ; les corrections en parallèle entrent en conflit ; sans agrégateur, plusieurs relecteurs produisent surtout du bruit. Ticket : BON-171.

### D7. Revue croisée par un second modèle sur les zones critiques

Paie, `packages/db`, auth et filtre `companyId` sont aussi relus par un autre modèle (ex. Codex), avec les mêmes grilles. Seuls le diff et les fixtures sont envoyés, jamais de données de salarié.

**Pourquoi :** un modèle qui se relit partage ses propres angles morts. Ticket : BON-173.

### D8. Une PR apporte ses preuves

- Captures Playwright (mobile et desktop, clair et sombre) et contrôle d'accessibilité axe, publiés en commentaire.
- Revue UI et UX sur l'aperçu déployé de la PR, d'abord sans bloquer la fusion le temps de mesurer le bruit.

Tickets : BON-176, BON-177.

### D9. Validation humaine selon le risque

- **Fusion sans relecture humaine possible :** docs, tests seuls, UI à faible risque, une fois CI et revues au vert.
- **Validation humaine obligatoire :** moteur de paie et cas de référence, `packages/db`, auth, tenant, `.claude/` et `.github/workflows/`.
- CodeRabbit reste le dernier filet. Son utilité est réévaluée avec les mesures (D11).

Ticket : BON-178.

### D10. L'outillage a son propre mode, et se livre en série

- `/implement` a un MODE D « Outillage » : plan validé par un humain avant d'écrire, essai à blanc d'un changement de skill sur un ticket déjà livré.
- Les tickets d'outillage se traitent un par un (ils touchent les mêmes fichiers) et ne sont jamais fusionnés automatiquement.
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
- Le point d'arrêt humain reste : l'utilisateur valide l'écran intégré, sur des captures Playwright (clair et sombre, desktop et mobile) ou avec `pnpm dev`, avant le commit.

**Pourquoi :** le code v0 devait être réimporté et corrigé à chaque écran (tokens, Base UI, textes, conteneur), et ses écarts au design system revenaient d'un écran à l'autre. Un agent qui travaille dans le dépôt voit les composants, les écrans voisins et les tests, et ses écarts sont attrapés par `tsc`, ESLint et Playwright avant la validation. Une seule direction artistique, écrite dans le design system, garde les écrans homogènes.

## Ordre de mise en place

1. Phase 0 : BON-166 (MODE D), puis BON-167. BON-181 dès que possible, pour la mesure de départ.
2. Phase 1 : BON-168, BON-169.
3. Phases 2 et 3, en parallèle : BON-170, BON-171 ; BON-172, BON-173. BON-172 avant le premier ticket de calcul de M3.
4. Phase 4 : BON-174, BON-175.
5. Phase 5 : BON-176, BON-177, BON-178.
6. Phase 6 : BON-179, BON-180.
