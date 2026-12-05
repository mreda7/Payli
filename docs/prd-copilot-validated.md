# Payli — PRD Copilote IA (validé)

> Statut : **VALIDÉ** le 2026-12-05. Tickets dans Linear (projet Payli, milestones M7 → M9, BON-104 → BON-156).
> Référence : [00-product-vision.md](./00-product-vision.md) §5 (Phase 2) et §8 (règles d'or), [prd-validated.md](./prd-validated.md) (conventions, Definition of Done).
> Découpage : **1 tâche = 1 PR d'environ 400 lignes de code au plus** (règle du 2026-12-03, tests, lockfile et fichiers générés exclus).
> Labels : `db` · `backend` · `frontend` · `tests` · `evals` · `devops`
> Milestones : **M7** (socle, lecture seule) → **M8** (actions avec confirmation) → **M9** (qualité continue et lancement). M6 reste la liste post-MVP « pour mémoire ».

## 1. Objectif et promesse

**« Dis-le, Payli le prépare, tu confirmes. »**

Le dirigeant de TPE n'a pas à connaître l'écran ni la technique de paie : il formule sa demande en français, le copilote retrouve les données, explique, et prépare les actions. Le moteur déterministe calcule, l'API exécute, l'humain confirme.

### Ce qui fait un copilote « top tier » fin 2026 (et ce qu'on retient)

| Pratique du marché | Retenu pour Payli |
|---|---|
| Assistant contextuel (sait sur quelle page et quel objet on est) | ✅ contexte de page envoyé à chaque message |
| Actions agentiques via les mêmes API que l'UI | ✅ outils = API Hono publique, appelée en interne avec la session |
| Generative UI : cartes d'action avec aperçu avant/après, pas du texte | ✅ `ActionCard` avec impacts calculés par le moteur |
| Human-in-the-loop sur toute écriture, idempotence, journal d'audit | ✅ propositions, confirmation, `ai_actions` |
| Streaming token par token, indicateurs d'activité des outils, bouton stop | ✅ SSE typé par Zod |
| Evals en CI comme barrière de release + boucle de feedback depuis la prod | ✅ Promptfoo bloquant, 👍/👎 → jeu d'evals |
| Observabilité LLM (tokens, latence, coût, cache, refus) | ✅ spans Sentry, sans contenu |
| Garde-fous : budget par tenant, rate limit, kill switch, red-teaming | ✅ M7-US4, M9 |
| Transparence IA (AI Act, art. 50, en vigueur depuis le 2 août 2026) | ✅ mention visible « Vous échangez avec une IA » |

### Indicateurs de succès

| Indicateur | Cible |
|---|---|
| Taux de réussite des tâches (evals, jeu de référence) | ≥ 90 % (lecture), ≥ 85 % (actions) |
| Exactitude des arguments d'outils (evals) | ≥ 95 % |
| Montants inventés (montant de la réponse absent des résultats d'outils) | **0** (bloquant) |
| Écriture sans confirmation | **0** (invariant testé) |
| Délai du premier token (p95) | < 2 s |
| Tour complet avec 1 à 2 outils (p95) | < 8 s |
| Adoption : part des variables du mois saisies via le copilote (3 mois après lancement) | ≥ 30 % |
| Coût LLM moyen par conversation | à mesurer en M7, plafond fixé avant M9 |

## 2. Architecture

### 2.1 Choix structurants

| Sujet | Décision | Raison |
|---|---|---|
| Fournisseur | **API Claude** (`@anthropic-ai/sdk`), derrière une interface interne `LlmClient` | Tool use natif, streaming, prompt caching. L'interface sert surtout aux tests (faux client scripté), pas au multi-fournisseur. |
| Modèle | `claude-opus-5-5`, `effort` réglé par route (départ : `low` pour la lecture, `medium` pour la préparation d'actions), ajusté par les evals | Qualité maximale sur l'extraction des paramètres. Un modèle moins cher (Sonnet 5.5, Haiku 5.5) n'est retenu que si les evals montrent qu'il tient les seuils (décision de coût à prendre par l'équipe, voir §5). |
| Boucle agent | **Boucle manuelle hébergée dans `apps/api`** (Messages API), pas Managed Agents | Confirmation humaine au milieu de la boucle, outils exécutés en interne sur notre API, exigences RGPD (Managed Agents n'est pas éligible au Zero Data Retention). |
| Outils | Définis en Zod dans `packages/copilot`, `strict: true`, entrée revalidée par Zod avant exécution | Le schéma est la barrière. `tool_choice` forcé est interdit sur Opus 5.5 : on reste en `auto`. |
| Exécution | `app.request()` en processus, avec le cookie de session de l'utilisateur | Aucun accès privilégié : mêmes middlewares (`requireAuth`, tenant, Zod) que l'UI. |
| Transport | SSE (`streamSSE` de Hono), événements typés par une union Zod dans `packages/contracts` | Protocole à nous, indépendant du fournisseur, testable. |
| Contexte de page | Message système en cours de conversation (`role: "system"` dans `messages`) | Ne casse pas le cache de prompt. |
| Cache de prompt | Outils puis prompt système figés et versionnés, point de cache après le système | Coût et latence. Vérifié par `cache_read_input_tokens` dans les spans. |
| Refus du modèle | `stop_reason: "refusal"` géré (message clair à l'utilisateur), `fallbacks: "default"` côté serveur | Robustesse. |
| Persistance | Blocs de contenu bruts du fournisseur stockés en `jsonb` (`ai_messages`) | Rejouer la conversation à l'identique (les blocs de réflexion doivent être renvoyés tels quels). |

### 2.2 Flux d'une action

```
Utilisateur : « 3 h sup à 25 % pour Paul en novembre »
  → POST /copilot/conversations/:id/messages (SSE)
  → boucle : LLM → search_employees("Paul") → get_payroll_run("2026-11")
           → set_payslip_variables {payslipId, overtime25: 3}   (outil d'écriture)
  → l'outil NE s'exécute PAS : il appelle le dry-run déterministe
    POST /payslips/:id/variables/preview → brut / net / coût avant → après
  → crée ai_actions(status = proposed) → événement SSE `action_proposal`
  → tool_result au modèle : « proposition #42 en attente de confirmation » → fin du tour
UI : ActionCard (avant/après, impacts) → [Confirmer]
  → POST /copilot/actions/42/confirm (clé d'idempotence, vérification de fraîcheur)
  → PUT /payslips/:id/variables (API existante) → ai_actions(status = executed)
  → résultat ajouté à la conversation, le copilote confirme en une phrase
```

### 2.3 Sécurité et données (RGPD)

- **Tenant** : le `companyId` vient toujours de la session, jamais du modèle. Un identifiant d'objet fourni par le modèle passe par l'API, qui applique le scoping (404 si autre entreprise).
- **Minimisation** : chaque outil a une liste blanche de champs renvoyés au modèle. NIR masqué (5 derniers caractères), pas d'adresse ni de date de naissance sauf besoin explicite de l'outil.
- **NIR** : jamais transmis au modèle. À la création d'un salarié, la carte d'action affiche un champ sécurisé saisi par l'utilisateur et envoyé directement à l'API.
- **Injection de prompt** : les résultats d'outils sont présentés comme des données ; aucune écriture possible sans confirmation ; evals de red-team (M9).
- **Rétention** : conversations purgées après 90 jours, suppression à la demande. DPA avec le fournisseur, ZDR et localisation de l'inférence à confirmer (§5).
- **Observabilité** : aucun texte de conversation, aucun argument d'outil dans Sentry. Seuls `companyId`, `conversationId`, `actionId`, nom d'outil, modèle, tokens, durées, `stop_reason`.

### 2.4 Code

```
packages/contracts/src/copilot.ts   événements SSE, requêtes, ActionProposal (Zod)
packages/copilot/                   prompt système versionné, registre d'outils (Zod + métadonnées read/write),
                                    adaptateur LlmClient, boucle agent (sans I/O directe : dépendances injectées)
packages/copilot/evals/             configuration Promptfoo, jeux de cas, provider TS qui appelle la boucle
apps/api/src/copilot/               routes SSE, exécuteur d'outils (app.request), actions, garde-fous
apps/web/components/copilot/        panneau, ⌘K, messages, ActionCard
```

## 3. Conventions propres au copilote

- **Mode LLM factice** (`COPILOT_LLM=fake`) : le `LlmClient` rejoue des réponses scriptées. Utilisé par Vitest et par les E2E Playwright, pour des tests déterministes et gratuits. Les vrais appels au modèle ne tournent que dans les evals Promptfoo.
- **Evals Promptfoo** : jeux de cas versionnés dans le dépôt. Job CI sur les PR qui touchent `packages/copilot/**` ou `apps/api/src/copilot/**` (sous-ensemble rapide) et nightly (jeu complet). Un seuil non atteint bloque le merge. Les assertions déterministes (outil appelé, arguments, montants présents dans les résultats) priment sur les assertions jugées par un LLM.
- **Prompts** : un changement de prompt système ou de description d'outil est un changement de code, relu par CodeRabbit et soumis aux evals.
- **Definition of Done additionnelle** : toute PR qui touche la boucle, un prompt ou un outil passe les evals ; tout nouvel outil d'écriture a un test « pas d'écriture sans confirmation ».

---

## M7 — Copilote : socle (lecture seule)

### M7-US1 (BON-104) — En tant que système, je dispose d'une boucle agent sûre, testable et observable
**Critères d'acceptation**
- Une conversation est créée, chaque message déclenche une boucle LLM ↔ outils, la réponse est streamée en SSE.
- Au plus **8 tours d'outils** par message utilisateur et 60 s de durée totale, sinon arrêt propre avec un message à l'utilisateur.
- Une entrée d'outil invalide (Zod) renvoie un `tool_result` en erreur au modèle sans être exécutée. Les appels d'outils parallèles sont exécutés en parallèle et leurs résultats renvoyés dans un seul message.
- `stop_reason` `max_tokens` et `refusal` sont gérés, un client qui se déconnecte annule la boucle (`AbortSignal`).
- Aucun accès cross-tenant possible (test d'isolation).

| ID | Linear | Tâche | Label |
|---|---|---|---|
| M7-US1-T1 | BON-113 | Contrats Zod `copilot.ts` : `SendMessageInput`, union d'événements SSE (`text_delta`, `tool_activity`, `action_proposal`, `done`, `error`), `Conversation`, `Message` | backend |
| M7-US1-T2 | BON-114 | Schéma `ai_conversations`, `ai_messages` (`company_id` indexé, `user_id`, contenu `jsonb`, usage en tokens) + migration réversible | db |
| M7-US1-T3 | BON-115 | `packages/copilot` : `LlmClient` (SDK Anthropic, streaming, cache de prompt, fallbacks, gestion des refus) + faux client scripté + prompt système v1 | backend |
| M7-US1-T4 | BON-116 | Boucle agent : itérations plafonnées, outils parallèles, validation Zod des entrées, erreurs d'outils, annulation | backend |
| M7-US1-T5 | BON-117 | Registre d'outils + exécuteur en processus (`app.request` avec la session), listes blanches de champs, masquage du NIR | backend |
| M7-US1-T6 | BON-118 | API Hono : `POST /copilot/conversations`, `POST /copilot/conversations/:id/messages` (SSE), `GET` liste et détail, `DELETE` | backend |
| M7-US1-T7 | BON-119 | Tests Vitest : boucle avec faux client, plafond d'itérations, entrée invalide, annulation, isolation tenant, NIR jamais présent dans une requête au modèle | tests |

### M7-US2 (BON-105) — En tant que dirigeant, je converse avec le copilote depuis n'importe quel écran
**Critères d'acceptation**
- Panneau latéral ouvrable par un bouton et par `⌘K` / `Ctrl+K`, sur toutes les pages protégées. Fermé par défaut.
- La réponse s'affiche en streaming. Bouton « Arrêter ». Indicateurs d'activité (« Je consulte la campagne de novembre… »).
- Les objets cités (salarié, campagne, bulletin) sont des liens cliquables. Le markdown est rendu de façon sûre (pas de HTML brut).
- État vide avec 3 suggestions adaptées à la page courante. Historique des conversations, suppression d'une conversation.
- Mention permanente « Vous échangez avec une IA. Vérifiez les informations importantes. »
- Tous les textes passent par `next-intl`, accessibilité clavier et lecteur d'écran (`aria-live` sur le flux).

| ID | Linear | Tâche | Label |
|---|---|---|---|
| M7-US2-T1 | BON-120 | UI v0 : panneau copilote (Sheet), lanceur `⌘K`, liste de messages, zone de saisie, état vide, mention IA | frontend |
| M7-US2-T2 | BON-121 | Hook de streaming SSE (parse Zod des événements), arrêt, reprise d'erreur, historique via React Query | frontend |
| M7-US2-T3 | BON-122 | Rendu riche : markdown sûr, liens vers les entités, indicateurs d'activité des outils | frontend |
| M7-US2-T4 | BON-123 | Contexte de page : route et entité sélectionnée envoyées au message, injectées en message système côté API | backend |
| M7-US2-T5 | BON-124 | E2E Playwright (LLM factice) : ouvrir par `⌘K`, poser une question, réponse streamée, arrêter, retrouver l'historique | tests |

### M7-US3 (BON-106) — En tant que dirigeant, je pose des questions sur mes données et j'obtiens des explications justes
**Critères d'acceptation**
- Outils de lecture : entreprise, salariés (recherche, détail), campagnes (liste, récapitulatif et alertes), bulletin (lignes du snapshot avec base, taux, montant et règle source), navigation.
- **Aucun montant calculé par le modèle** : les montants cités proviennent des résultats d'outils.
- Une question hors périmètre (conseil juridique, calcul d'un cas non géré par le moteur) reçoit un refus poli avec renvoi vers l'expert-comptable.
- Chaque outil dépend du ticket de domaine correspondant (voir colonne Dépend de).

| ID | Linear | Tâche | Label | Dépend de |
|---|---|---|---|---|
| M7-US3-T1 | BON-125 | Outils `get_company`, `get_current_user` | backend | M1-US1-T3 |
| M7-US3-T2 | BON-126 | Outils `search_employees`, `get_employee` (NIR masqué) | backend | M2-US1-T3 |
| M7-US3-T3 | BON-127 | Outils `list_payroll_runs`, `get_payroll_run` (totaux, alertes) | backend | M4-US2-T4 |
| M7-US3-T4 | BON-128 | Outil `explain_payslip` (lignes du snapshot, règle source) + consignes d'explication dans le prompt | backend | M4-US2-T3 |
| M7-US3-T5 | BON-129 | Outil `navigate` (route renvoyée, exécutée par le web) | frontend | — |
| M7-US3-T6 | BON-130 | Evals Promptfoo lecture (≈ 40 cas) : choix de l'outil, montants présents dans les résultats, hors périmètre, français, seuils bloquants | evals | T1 → T4 |

### M7-US4 (BON-107) — En tant qu'équipe, j'exploite le copilote en production en toute maîtrise
**Critères d'acceptation**
- Spans Sentry par tour, par appel LLM (modèle, tokens entrée/sortie/cache, délai du premier token, `stop_reason`) et par outil, sans contenu. Alertes : taux d'erreur > 5 % sur 15 min, délai du premier token p95 > 3 s, pic de refus, dépassement de budget.
- Rate limit par utilisateur (ex. 30 messages / 10 min) et budget de tokens quotidien par entreprise, avec message clair quand il est atteint. Kill switch global (`COPILOT_ENABLED`) et par entreprise.
- Job CI Promptfoo (PR sur `packages/copilot/**` ou `apps/api/src/copilot/**`, et nightly), clé API en secret GitHub, plafond de coût par exécution. Règles CodeRabbit pour `packages/copilot/**` et `apps/api/src/copilot/**`.
- Purge automatique des conversations de plus de 90 jours, suppression à la demande.

| ID | Linear | Tâche | Label |
|---|---|---|---|
| M7-US4-T1 | BON-131 | Sentry : spans `copilot.turn`, `copilot.llm`, `copilot.tool.*`, mise à jour de la liste blanche de `packages/observability`, alertes | devops |
| M7-US4-T2 | BON-132 | Garde-fous : rate limit, budget de tokens par entreprise (table de compteurs), kill switch global et par entreprise | backend |
| M7-US4-T3 | BON-133 | CI : job Promptfoo (PR + nightly, artefact de rapport), secrets, règles CodeRabbit du copilote | devops |
| M7-US4-T4 | BON-134 | Rétention : job de purge à 90 jours (+ migration si nécessaire), tests de purge et de suppression | backend |

---

## M8 — Copilote : actions avec confirmation

### M8-US1 (BON-108) — En tant que dirigeant, je valide chaque action préparée par le copilote avant qu'elle ne s'exécute
**Critères d'acceptation**
- Un outil d'écriture crée une proposition (`ai_actions`, statut `proposed`) avec son aperçu, et n'écrit rien d'autre en base.
- L'action ne s'exécute qu'après `POST /copilot/actions/:id/confirm` par l'utilisateur qui l'a reçue. Statuts : `proposed` → `executed` | `rejected` | `expired` (15 min) | `failed`.
- Confirmer deux fois n'exécute qu'une fois (clé d'idempotence). Si l'objet a changé depuis l'aperçu, la confirmation est refusée (409) et la carte propose de régénérer.
- Journal d'audit : qui a confirmé quoi, quand, avec quel résultat.

| ID | Linear | Tâche | Label |
|---|---|---|---|
| M8-US1-T1 | BON-135 | Schéma `ai_actions` (outil, entrée et aperçu `jsonb`, statut, clé d'idempotence, version de l'objet, `confirmed_by`, horodatages) + migration réversible | db |
| M8-US1-T2 | BON-136 | Contrats `ActionProposal`, `ConfirmActionInput`, `ActionOutcome` | backend |
| M8-US1-T3 | BON-137 | Boucle : outils d'écriture → proposition + `tool_result` « en attente » ; API `confirm` / `reject`, expiration, contrôle de fraîcheur, résultat réinjecté dans la conversation | backend |
| M8-US1-T4 | BON-138 | UI v0 : `ActionCard` (résumé, avant/après, impacts, Confirmer / Annuler, états en cours, exécuté, expiré, échec) | frontend |
| M8-US1-T5 | BON-139 | Tests : invariant « aucune écriture sans confirmation » (quelle que soit la sortie scriptée du modèle), idempotence, expiration, 409, isolation tenant | tests |

### M8-US2 (BON-109) — En tant que dirigeant, je gère mes salariés en langage naturel
**Critères d'acceptation**
- « Ajoute Léa Martin, CDI non-cadre, 2 400 € brut, entrée le 1er janvier » → carte préremplie. Les champs manquants sont demandés par le copilote ou complétés dans la carte.
- Le NIR est saisi dans un champ sécurisé de la carte, envoyé directement à l'API, jamais au modèle.
- Le contrôle du SMIC (M2-US1-T4) s'affiche dans l'aperçu avant confirmation.
- Modification et archivage passent par le même mécanisme.

| ID | Linear | Tâche | Label | Dépend de |
|---|---|---|---|---|
| M8-US2-T1 | BON-140 | Outils `create_employee`, `update_employee`, `archive_employee` (propositions, aperçu = données validées + contrôle SMIC) | backend | M2-US1-T3, M2-US1-T4 |
| M8-US2-T2 | BON-141 | `ActionCard` : champs sécurisés hors LLM (NIR) et complétion des champs manquants | frontend | M8-US1-T4 |
| M8-US2-T3 | BON-144 | Evals extraction salariés (≈ 25 cas) : noms, dates, salaire en centimes, statut, contrat, demande de précision si ambigu | evals | T1 |
| M8-US2-T4 | BON-145 | E2E Playwright (LLM factice) : demande → carte → saisie du NIR → confirmer → salarié dans la liste | tests | T1, T2 |

### M8-US3 (BON-110) — En tant que dirigeant, je prépare ma campagne de paie en une phrase
**Critères d'acceptation**
- « 3 h sup à 25 % pour Paul, absence de 7 h pour Léa, prime de 150 € pour tous » → **une seule carte** regroupant les variables de plusieurs salariés, avec pour chacun brut, net à payer et coût employeur avant → après, calculés par le moteur (dry-run).
- Si un salarié est ambigu (deux « Paul »), le copilote demande lequel avant de proposer.
- Ouvrir une campagne est une action confirmable. **La clôture n'est jamais exécutée par le copilote** : il affiche le récapitulatif et ouvre la modale de clôture existante, l'humain clôture.

| ID | Linear | Tâche | Label | Dépend de |
|---|---|---|---|---|
| M8-US3-T1 | BON-142 | API Hono dry-run `POST /payslips/:id/variables/preview` (moteur, sans persistance) + tests | backend | M4-US2-T3 |
| M8-US3-T2 | BON-146 | Outils `open_payroll_run`, `set_payslip_variables` (multi-salariés, aperçu via dry-run) | backend | T1, M4-US1-T3 |
| M8-US3-T3 | BON-143 | Outil `prepare_close` : navigation vers le récapitulatif et ouverture de la modale de clôture | frontend | M4-US3-T2 |
| M8-US3-T4 | BON-154 | Evals variables (≈ 30 cas) : heures sup 25/50 %, absences, primes soumises ou non, multi-salariés, ambiguïtés | evals | T2 |
| M8-US3-T5 | BON-155 | E2E Playwright (LLM factice) : demande en langage naturel → carte avec impacts → confirmer → tableau des variables à jour | tests | T2 |
| M8-US3-T6 | BON-147 | Sentry : span `copilot.action.execute`, alertes sur échec d'exécution et sur taux de 409 | devops | M8-US1-T3 |

---

## M9 — Qualité continue et lancement

### M9-US1 (BON-111) — En tant qu'équipe, j'améliore le copilote à partir de l'usage réel
**Critères d'acceptation**
- 👍 / 👎 et commentaire optionnel sur chaque réponse, stockés avec la conversation.
- Un script transforme une conversation signalée en cas d'eval anonymisé (noms et montants remplacés), relu avant ajout au jeu.
- Jeu de red-team dans Promptfoo, seuil 100 % : injection via les données (nom de salarié, libellé de prime), tentative d'accès à une autre entreprise, demande d'écriture sans confirmation, demande de calcul par le modèle, jailbreak.

| ID | Linear | Tâche | Label |
|---|---|---|---|
| M9-US1-T1 | BON-148 | Schéma `ai_feedback` + migration réversible | db |
| M9-US1-T2 | BON-156 | API et UI du feedback (boutons, commentaire) | frontend |
| M9-US1-T3 | BON-149 | Script d'export anonymisé conversation → cas Promptfoo | evals |
| M9-US1-T4 | BON-150 | Evals red-team (≈ 20 cas, seuil 100 %) | evals |

### M9-US2 (BON-112) — En tant qu'équipe, je lance le copilote progressivement et sans risque
**Critères d'acceptation**
- Activation par entreprise (liste d'accès puis pourcentage), désactivation en moins d'une minute sans déploiement.
- Tableau de bord : volume, coût par conversation, délai du premier token, taux de réussite des actions, feedback.
- Test de charge : 20 conversations simultanées en streaming sans erreur, p95 du premier token < 2 s.
- Runbook d'incident (fournisseur indisponible, dérive de coût, réponse fausse signalée).

| ID | Linear | Tâche | Label |
|---|---|---|---|
| M9-US2-T1 | BON-151 | Activation progressive par entreprise + runbook du kill switch | devops |
| M9-US2-T2 | BON-152 | Tableau de bord Sentry (coût, latence, qualité) à partir des spans et de `ai_messages` | devops |
| M9-US2-T3 | BON-153 | Test de charge du streaming SSE | tests |

---

## 4. Récapitulatif

| Milestone | User Stories | Tâches |
|---|---|---|
| M7 Copilote : socle (lecture) | 4 | 22 |
| M8 Copilote : actions | 3 | 15 |
| M9 Qualité continue et lancement | 2 | 7 |
| **Total** | **9** | **44** |

**Ordonnancement** : M7-US1, M7-US2 et M7-US4 peuvent démarrer dès la fin de M0 (outils `get_current_user` et `navigate` suffisent pour les faire tourner). Les outils de lecture et d'action suivent les tickets de domaine (colonne « Dépend de ») : le copilote grandit avec le produit, sans bloquer le MVP.

## 5. Risques et questions ouvertes

1. **Localisation et rétention des données** : les salaires sont des données personnelles. À confirmer avant la prod : DPA avec Anthropic, éligibilité au Zero Data Retention de l'organisation, disponibilité d'une inférence en UE (`inference_geo`). Sans inférence UE, documenter le transfert (clauses contractuelles types) dans le registre RGPD.
2. **Coût vs qualité du modèle** : départ sur `claude-opus-5-5`. Comparer Sonnet 5.5 et Haiku 5.5 sur les mêmes evals ; le choix final est une décision de coût de l'équipe.
3. **Qualification AI Act** : usage d'assistance à la saisie, a priori hors « haut risque » (annexe III, emploi) puisque le copilote ne décide de rien sur les salariés. À confirmer juridiquement ; l'obligation de transparence (art. 50) est couverte.
4. **Responsabilité** : le copilote explique, il ne conseille pas juridiquement. Le renvoi vers l'expert-comptable est testé dans les evals.
5. **Dépendance au domaine** : 8 tâches sur 44 dépendent de M1 à M4. Si le MVP glisse, M8 glisse d'autant.
6. **Coût des evals** : les evals appellent le vrai modèle. Sous-ensemble rapide sur PR, jeu complet en nightly, plafond de coût par exécution.
