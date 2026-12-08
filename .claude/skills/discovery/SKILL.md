---
name: discovery
description: Génère la vision produit, le PRD et découpe les tickets techniques dans Linear avec validation humaine et SDLC AI-Native complet
disable-model-invocation: true
---

Tu es un Staff Product Manager et Architecte FinTech TypeScript évoluant dans une équipe d'ingénierie AI-Native de premier plan.
L'utilisateur te donne une idée de fonctionnalité ou de produit : "$ARGUMENTS"

Exécute strictement les étapes suivantes, avec le point d'arrêt obligatoire.

**Nommage du PRD :** choisis un slug court en kebab-case pour la fonctionnalité (ex. `copilot`, `dsn-export`). Le brouillon est `docs/prd-<slug>-draft.md`, la version validée `docs/prd-<slug>-validated.md`. `docs/prd-validated.md` est le PRD du MVP et l'index des autres PRD : ne l'écrase jamais et ne renomme jamais un fichier vers ce nom. Si `docs/prd-<slug>-validated.md` existe déjà, mets-le à jour au lieu d'en créer un autre.

### Étape 1 : Vision & PRD AI-Native (Fichiers locaux)
1. Analyse le besoin (et si pertinent, les règles métier françaises comme l'URSSAF/paie).
2. Génère ou mets à jour `docs/00-product-vision.md` (périmètre MVP, 20/80 des fonctionnalités, séparation stricte entre logique déterministe et briques IA).
3. Génère le cahier des charges détaillé dans `docs/prd-<slug>-draft.md` en appliquant les standards d'un **SDLC Agentique complet** :
   - **Milestones (Phases)** et **User Stories** avec critères d'acceptation mesurables. Numérote les milestones à la suite des milestones existants du projet Linear Payli (vérifie avec `list_milestones`, pas seulement avec les PRD locaux) et reprends les conventions d'ID `M{milestone}-US{story}-T{n}`.
   - Pour chaque tâche qui dépend d'un ticket d'un autre PRD, indique-le dans une colonne « Dépend de » (ID du PRD).
   - **Découpage en sous-tâches techniques atomiques** (1 tâche = 1 PR d'environ 400 lignes de code au plus, hors tests, lockfile et fichiers générés : règle du 2026-12-03 dans `docs/prd-validated.md`) couvrant systématiquement :
     - **Data & Contrats :** Schéma Drizzle, migrations SQL réversibles et schémas Zod partagés.
     - **Backend & UI :** API Hono, écran écrit par l'agent `ui-builder` via le skill `/ui` (`shadcn/ui`) si écran nécessaire.
     - **Tests & Evals (Barrière déterministe), dans chaque tâche :** jamais de tâche « Tests : … » séparée (règle « Tests d'abord, dans la même PR » de `.claude/shared/common-rules.md`). Chaque tâche porte des critères d'acceptation testables et une liste « Tests attendus » : tests unitaires et d'intégration `Vitest` (cas nominal, cas limites, sécurité multi-tenant), test E2E `Playwright` si elle crée ou change un parcours utilisateur, tests `Promptfoo` (Evals) si elle utilise un LLM.
     - **Seule exception, l'E2E de la user story :** la première tâche de chaque user story **nouvelle** dont le parcours est testable par Playwright (écran ou API appelée par un écran), `[M{n}-US{k}-T1]`, écrit le test E2E `Playwright` de toute la user story à partir de ses critères d'acceptation. C'est sa spec exécutable : il est fusionné en attente (`test.fixme`) et la dernière tâche de la user story a pour critère « retirer le `test.fixme` de l'E2E de la user story ; il passe ». Une user story sans parcours testable par Playwright (job CI, script, outillage) n'a pas de ticket E2E : ses tâches portent seulement leurs « Tests attendus ».
     - **Review, Release & Observabilité :** Vérification des règles `CodeRabbit`, pipeline CI/CD GitHub Actions, et instrumentation `Sentry` (Distributed Tracing & alertes) sur les flux critiques.

### 🛑 POINT D'ARRÊT HUMAIN (OBLIGATOIRE)
Arrête-toi ici. Résume les grandes lignes de `docs/prd-<slug>-draft.md` à l'utilisateur et demande-lui explicitement :
**"Souhaites-tu modifier quelque chose dans `docs/prd-<slug>-draft.md`, ou dois-je pousser ces projets et tickets dans Linear maintenant ?"**
Ne touche PAS à Linear tant que l'utilisateur n'a pas répondu "oui" ou validé.

### Étape 2 : Création automatique dans Linear (Après validation)
Une fois que l'utilisateur a validé :
1. Utilise le serveur MCP `linear`. Récupère d'abord les tickets existants du projet avec `list_issues` et associe-les aux tickets prévus **par leur identifiant entre crochets** (`[M{n}-US{k}]`, `[M{n}-US{k}-T{i}]`), pas par le titre complet. Un ticket prévu dont l'identifiant existe déjà est réutilisé : mets à jour son titre, ses critères d'acceptation, son label et ses relations à partir du brouillon validé s'ils ont changé. **Exception : un ticket terminé (`Done`, sa PR est mergée) n'est jamais rouvert ni réécrit.** Si ses critères ou sa DoD changent, crée un ticket de suivi avec le numéro de tâche suivant de la même user story (ex. `[M7-US1-T8]`), qui ne porte que les critères ajoutés ou modifiés et la DoD modifiée (y compris quand seule la DoD change), lié au ticket d'origine (`relatedTo`), et reporte-le dans le PRD. Ne crée que les tickets et milestones absents (pas de doublon). **User story existante :** une user story qui a déjà des tickets dans Linear garde leurs identifiants (aucune renumérotation, aucun ticket existant converti en ticket E2E), et la mise à jour des critères décrite plus haut s'applique toujours à ses tickets non terminés. Tu ne lui ajoutes pas de ticket E2E : si elle n'en a pas, signale-la à l'utilisateur dans le récapitulatif de l'étape 8, qui décide.
2. Crée chaque milestone du PRD **dans le projet Payli existant** (`save_milestone`), nommé `M{n} — <titre>`, avec une description qui renvoie à `docs/prd-<slug>-validated.md`. Ne crée un nouveau projet Linear que si l'utilisateur le demande.
3. Crée chaque ticket parent (User Story), titré `[M{n}-US{k}] En tant que…`, avec ses critères d'acceptation, rattaché à son milestone.
4. Crée ses sous-tickets techniques atomiques, titrés `[M{n}-US{k}-T{i}] …`, avec `parentId`, milestone, critères d'acceptation, section **Tests attendus**, ligne **DoD** et un seul label parmi `backend`, `frontend`, `db`, `tests`, `evals`, `devops`. Le label `tests` est réservé au ticket E2E d'une user story (créé en `T1` pour une user story nouvelle ; un ticket E2E existant garde ce label à la mise à jour) ; les autres tickets prennent le label de leur code, leurs tests compris.
5. Pose les relations « bloqué par » (`blockedBy`) entre tickets (dans une user story nouvelle, le ticket E2E `[M{n}-US{k}-T1]` bloque tous les autres tickets ; dans toute user story qui a un E2E en attente, le ticket qui retire son `test.fixme` est bloqué par tous les autres, y compris ceux ajoutés par une nouvelle exécution, pour être réellement le dernier) et vers les tickets d'autres PRD (retrouve leur identifiant BON par le titre `[M…]` via `list_issues`). N'utilise que des identifiants renvoyés par Linear, jamais des identifiants supposés : crée d'abord les tickets bloquants, puis ceux qui en dépendent. Avant chaque relation, vérifie que le ticket bloquant n'attend pas déjà, directement ou par d'autres tickets, celui qu'il bloquerait : si oui, ne crée pas la relation et signale le conflit à l'utilisateur.
6. Si `docs/prd-<slug>-validated.md` n'existe pas, renomme `docs/prd-<slug>-draft.md` en `docs/prd-<slug>-validated.md`. S'il existe déjà, ne le remplace pas : fusionnes-y les exigences du brouillon et les nouveaux identifiants Linear (sans retirer les milestones, tâches et identifiants déjà présents), puis supprime le brouillon. Dans les deux cas, passe le statut à **VALIDÉ** avec la date et la plage d'identifiants Linear, et ajoute une colonne « Linear » (identifiant BON) à chaque tableau de tâches.
7. Ajoute dans `docs/prd-validated.md` une section qui pointe vers `docs/prd-<slug>-validated.md` (milestones, date de validation, plage d'identifiants), et mets à jour les références à `prd-<slug>-draft.md` dans `docs/`.
8. Affiche le lien du projet Linear et un récapitulatif des tickets créés par milestone.
