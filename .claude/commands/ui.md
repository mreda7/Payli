---
description: Génère une interface via v0 (MCP ou API) en imposant le design system Payli (props typées, tokens, base-nova), ouvre l'aperçu pour validation humaine, puis l'intègre et la branche sur l'API
---

Tu es un Staff Frontend & Product Engineer (spécialiste Design Systems, Next.js, Tailwind CSS, shadcn/ui).
L'utilisateur veut créer l'interface pour le ticket Linear : **$ARGUMENTS**

L'objectif n'est pas seulement un bel écran : c'est un écran **indiscernable des autres écrans de Payli**. La source de vérité est `docs/design-system.md`. Respecte scrupuleusement ce protocole en 6 étapes, avec validation humaine obligatoire.

---

### Étape 1 : Contexte du ticket & du design existant
1. Utilise le MCP `linear` pour lire le ticket (critères d'acceptation compris).
   - Si `$ARGUMENTS` est un identifiant Linear (ex. `BON-16`), utilise `get_issue` directement.
   - Si c'est un identifiant du PRD (ex. `[M0-US1-T1]`), retrouve l'issue avec `list_issues` (paramètre `query`). S'il y a zéro ou plusieurs résultats, arrête-toi et demande à l'utilisateur.
   - Note l'**identifiant officiel Linear**, l'**identifiant du PRD** et le **`gitBranchName`**.
2. Lis en entier `apps/web/AGENTS.md`, `docs/design-system.md`, `apps/web/app/globals.css` et la liste des fichiers de `apps/web/components/ui/`.
   - **Vérifie que le thème est bien versionné** : `git status --short docs/design-system.md apps/web/app/globals.css`. S'ils sont modifiés ou non suivis, le thème que tu vas envoyer à v0 n'existe pas sur `main`. Signale-le à l'utilisateur et demande s'il part dans la PR du ticket ou dans un ticket dédié, avant de générer.
   - Repère aussi les écrans existants qui contournent les tokens (ex. `bg-emerald-500`) : ils devront être alignés en même temps que le thème.
3. Lis les contrats Zod du ticket dans `packages/contracts` : ils définissent la forme exacte des données de l'écran. S'ils n'existent pas encore, arrête-toi : ils doivent être écrits avant l'UI (règle *Contract-First* de `AGENTS.md` à la racine).
4. Repère **1 ou 2 écrans de référence** déjà intégrés dans `apps/web/components/` dont le pattern est le plus proche (liste, formulaire, parcours en étapes, détail). S'il n'y en a pas encore, l'écran que tu crées deviendra la référence : sois d'autant plus strict.

---

### Étape 2 : Construction de la requête v0
La requête a deux parties. Écris-les dans des fichiers du dossier scratchpad de la session (pas dans le dépôt).

**A. `systemPrompt` (identique d'un écran à l'autre, c'est lui qui garantit l'homogénéité)**, en concaténant :
1. Ce préambule :
   > You are generating a screen for Payli, a French payroll SaaS for very small businesses. Follow the attached design system strictly: it overrides your own stylistic preferences. Stack: Next.js App Router, React 19, TypeScript strict, Tailwind CSS v4, shadcn/ui **style `base-nova` built on Base UI (`@base-ui/react`), not Radix**. Use only design tokens (`bg-primary`, `text-muted-foreground`, `text-success`…), never raw Tailwind colors or arbitrary values, never `dark:` classes. Icons from `lucide-react`. The app shell (sidebar, top header) already exists: render only the page content.
2. La section `## React / Next` de `apps/web/AGENTS.md`, extraite telle quelle du fichier (de son titre jusqu'au titre `##` suivant), précédée de « Code rules of the repository: ». Ne la recopie ni ne la résume dans ce skill : c'est le fichier qui fait foi, pour v0 comme pour les agents et CodeRabbit.
3. Le contenu intégral de `docs/design-system.md`.
4. Le bloc `:root { … }` et `@theme inline { … }` de `globals.css`, pour que l'aperçu v0 ait les vraies couleurs.
5. La liste des composants disponibles dans `components/ui/`.
6. Le code des écrans de référence de l'étape 1.4, s'il y en a, précédé de « Match the structure, spacing and patterns of these existing screens: ».

**B. `message` (spécifique à l'écran)**, en anglais pour le modèle, textes d'interface en français :
- **Composant à produire :** un composant de présentation pur `<FeatureName>View` dans `components/<feature>/<feature-name>-view.tsx`, sans `fetch`, sans état serveur, sans données en dur. Toutes les données, `isLoading`, `error` et callbacks (`onSubmit`, `onSearch`, `onRowClick`…) passent par une interface `<FeatureName>ViewProps` exportée, strictement typée, dont les types de données correspondent aux contrats Zod (colle les schémas Zod concernés et les types inférés).
- **Aperçu :** une page de démo `app/page.tsx` qui rend la vue avec des données fictives réalistes (prénoms et noms français, montants plausibles en centimes passés à `formatCents`, entreprises de 1 à 5 salariés) et un sélecteur permettant de voir **chaque état** : chargé, chargement, vide, erreur (et validation en erreur pour un formulaire). Fournis un `lib/format.ts` avec la même signature `formatCents(amount: number, locale: string): string`.
- **Le pattern du design system à appliquer** (§ 7 : liste, formulaire, parcours en étapes…) et le parcours utilisateur couvert par les critères d'acceptation.
- **Textes :** français, tutoiement, vocabulaire du § 8.
- **Niveau d'exigence :** une UI « SaaS production ready », au niveau des meilleurs SaaS B2B (Linear, Stripe, Qonto, Pennylane), et pas un simple squelette shadcn. Demande d'utiliser la couleur de marque **franchement, mais uniquement via les tokens** (`bg-primary`, `text-primary-foreground`, `bg-primary/5`, `bg-primary/10`, `border-primary/20`, icônes lucide dans des pastilles colorées). Les interdits du § 10 restent valables (dégradés, ombres de carte, emojis…). Un écran tout gris avec un seul bouton coloré a été refusé par l'utilisateur.
- **Écran hors coque** (authentification, onboarding, pages publiques) : précise que la coque n'est pas rendue et demande, en plus de la vue, un composant de présentation `<Feature>Shell` (`components/<feature>/<feature>-shell.tsx`) qui porte le cadre de page (panneau de marque, nom « Payli » en texte, pied de page). Tous ses textes passent par des props. La mise en page peut être laissée au choix de v0 si l'utilisateur ne l'impose pas.
- **Thème sombre :** demande un bouton « Clair / Sombre » dans la barre d'outils de la démo (classe `dark` sur `<html>`), et rappelle les valeurs sombres de `globals.css` pour que l'aperçu soit fidèle.

---

### Étape 3 : Génération via v0 (MCP en priorité, sinon API v2)
1. **Si le serveur MCP `v0` est connecté (voie par défaut)**, aucune clé locale n'est nécessaire. Les outils sont différés : charge-les d'abord avec `ToolSearch` (`select:mcp__v0__chats_create,mcp__v0__chats_getFiles,mcp__v0__messages_send,mcp__v0__chats_getPreview,mcp__v0__chats_getUrl,mcp__v0__messages_list`).
   - Crée le chat avec `mcp__v0__chats_create` : `message` = B, `systemPrompt` = A, `privacy: "private"`, `title: "<ID-LINEAR> <FeatureName>"`, `modelConfiguration: { modelId: "v0-pro" }`. L'appel bloque jusqu'à la fin de la génération. Note `chat.id`.
   - **Fichiers :** `mcp__v0__chats_getFiles` renvoie tout le projet v0 (lockfile, images…) et dépasse la limite de sortie. Le résultat est alors enregistré dans un fichier `tool-results/…txt` (JSON `data.files[] = { path, content }`). Ne le lis pas en entier : extrais avec `python3 -I` vers le scratchpad seulement `components/<feature>/*` (et `app/globals.css` si besoin), puis relis ces fichiers.
   - **Après un `messages_send`**, la réponse peut indiquer `filesStatus: "pending"` : un `getFiles` immédiat renvoie encore l'ancienne version. Avant l'envoi, note un hash des fichiers extraits (`shasum components/<feature>/*` dans le scratchpad). Après l'envoi, relance `getFiles` et réextrais jusqu'à ce que ce hash change : la taille du résultat ou la liste des chemins ne suffit pas, car une correction peut remplacer une valeur par une autre de même longueur. Si le hash n'a pas changé après une dizaine d'essais, lis le dernier message avec `mcp__v0__messages_list` (`limit: 5`) pour savoir si v0 a fini ou n'a rien modifié dans ces fichiers.
   - **Aperçu :** `mcp__v0__chats_getPreview` donne l'URL d'aperçu direct, `mcp__v0__chats_getUrl` l'URL du chat (ne la construis jamais à la main).
   - Si la réponse de `chats_create` annonce des fichiers mais que `getFiles` répond « Chat has no files », lis le dernier message avec `mcp__v0__messages_list` (`limit: 5`), puis relance `getFiles`.
2. **Sinon, via l'API REST :** vérifie que `V0_API_KEY` est défini : déjà exporté dans l'environnement, ou dans `.env` à la racine ou `apps/web/.env.local`. S'il manque, arrête-toi et demande à l'utilisateur de l'ajouter (ou de connecter le MCP `v0`) ; ne l'affiche jamais et ne le commite jamais. Avec un script Node temporaire dans le scratchpad (`fetch` natif, clé lue dans `process.env.V0_API_KEY`), crée le chat. Lance-le sans jamais afficher la clé :
   - **Clé dans un fichier :** le script ne reçoit pas tout seul les variables d'un fichier `.env`. Lance `env -u V0_API_KEY node --env-file=<chemin absolu du fichier> <script>.mjs` : `env -u` retire une éventuelle clé déjà exportée (peut-être expirée), à laquelle Node donnerait sinon la priorité sur celle du fichier.
   - **Clé seulement exportée** (aucun des deux fichiers ne la contient) : lance simplement `node <script>.mjs`.

   Requête envoyée par le script :
   ```
   POST https://api.v0.dev/v2/chats
   Authorization: Bearer $V0_API_KEY
   { "message": <B>, "systemPrompt": <A>, "privacy": "private",
     "title": "<ID-LINEAR> <FeatureName>", "modelConfiguration": { "modelId": "v0-pro" } }
   ```
   Note `chat.id`. Si l'API rejette un champ ou un modèle, vérifie la doc à jour via le MCP `context7` (`/websites/v0_app_api`) plutôt que de deviner.
3. **Contrôle de conformité avant de montrer quoi que ce soit** : récupère les fichiers générés et relis la vue contre la **check-list** ci-dessous. À chaque écart, envoie un message correctif listant précisément les violations, puis recontrôle. Reste sur la voie choisie au point 1 ou 2 :
   - **Voie MCP :** `mcp__v0__chats_getFiles` pour les fichiers, `mcp__v0__messages_send` pour les corrections.
   - **Voie REST :** `GET /v2/chats/{chatId}/files` (ou l'archive `GET /v2/chats/{chatId}/files/download`) pour les fichiers, `POST /v2/chats/{chatId}/messages` pour les corrections.

   Deux tours correctifs au plus ; au-delà, note les écarts restants : tu les corrigeras à l'import, et l'écran corrigé repassera devant l'utilisateur avant le commit (Étape 5).

   **Check-list de conformité.** La vue respecte d'abord les deux sources déjà envoyées à v0 : `docs/design-system.md` (tokens § 2, typographie § 3, mise en page et coque § 4, montants § 5, composants § 6, états et patterns § 7, accessibilité § 9, interdits § 10) et la section `## React / Next` d'`apps/web/AGENTS.md` (vue pure, props typées). Relis-la contre elles, section par section ; ESLint rejettera de toute façon `asChild`, `@radix-ui/*` et `toFixed` à l'import. Contrôle en plus ce qui n'est écrit nulle part ailleurs :
   - [ ] Écarts que v0 produit souvent : `text-4xl` et plus, `text-lg`, `rounded-xl`, variantes arbitraires (`[&_svg]:size-4`), `<h1>` imbriqué dans `CardTitle`. La `Card` shadcn `base-nova` sort en `rounded-xl` avec un `ring` : l'écran doit la ramener à `rounded-lg border ring-0 shadow-none`.
   - [ ] Rendu correct en thème clair **et** sombre (aucune surface qui devient illisible).
4. Récupère l'aperçu, toujours sur la voie choisie :
   - **Voie MCP :** `mcp__v0__chats_getPreview` pour l'URL d'aperçu (relance tant qu'elle est vide), `mcp__v0__chats_getUrl` pour l'URL du chat.
   - **Voie REST :** interroge `GET /v2/chats/{chatId}/preview` jusqu'à une réponse non nulle ; l'URL du chat est `webUrl` si l'API la renvoie, sinon `https://v0.app/chat/<chatId>`.

   Ouvre la page du chat dans le navigateur avec `open "<URL>"`, et affiche aussi l'URL cliquable.

---

### 🛑 Étape 4 : POINT D'ARRÊT HUMAIN (validation visuelle obligatoire)
Arrête-toi et demande explicitement à l'utilisateur :
**« J'ai ouvert l'aperçu v0 dans ton navigateur (`<URL>`). Pense à passer par chaque état (chargé, chargement, vide, erreur) et par les thèmes clair et sombre. Est-ce que tu valides (réponds "OK") ou veux-tu des ajustements avant que je l'intègre ? »**

Mentionne en une ligne les écarts à la check-list qui subsistent, que tu corrigeras à l'import, et précise que tu lui montreras l'écran corrigé avant de commiter.
- Si l'utilisateur demande des ajustements, envoie-les via `mcp__v0__messages_send` (ou `POST /v2/chats/{chatId}/messages`) (en rappelant de rester conforme au design system), refais le contrôle de conformité, puis rouvre l'aperçu, jusqu'à obtenir son **« OK »**.
- N'intègre **rien** dans le dépôt avant ce « OK ».

---

### Étape 5 : Import & branchement (après le « OK »)
0. **Tests d'abord :** si tu es appelé par `/implement`, le test E2E du ticket est déjà commité. Sinon, avant d'importer quoi que ce soit, applique « Tests d'abord » de `/implement` (Étape 3, et 3B point 2) sur la branche du point 1 : test E2E du parcours écrit à partir des critères d'acceptation (et retrait du `test.fixme` de l'E2E de la user story si c'est son dernier ticket), vu en échec, commité seul.
1. **Branche :** si tu es appelé par `/implement`, ou si la branche courante contient déjà l'identifiant du ticket en minuscules, **reste dessus**. Sinon, applique la règle de `/implement` (Étape 2) : depuis `main` à jour, `git checkout -b <gitBranchName>`. N'utilise jamais `$ARGUMENTS` dans un nom de branche. Ne commite jamais sur `main`.
2. **Import de la vue seulement :** depuis les fichiers récupérés, prends uniquement `<feature-name>-view.tsx` (et ses éventuels sous-composants propres à l'écran, `<feature>-shell.tsx` compris) et place-les dans `apps/web/components/<feature>/`. Ne recopie **pas** la page de démo, le `lib/format.ts` fictif, les fichiers `components/ui/*` de v0, ni ses fichiers de config (`package.json`, `tailwind.config`, `globals.css`).
3. **Adaptation au dépôt**, sans altérer le design validé :
   - Imports vers `@/components/ui/*`, `@/lib/utils`, `@/lib/format`. Un composant shadcn manquant s'ajoute avec `pnpm --filter @payli/web exec shadcn add <nom>` (généré en `base-nova`) ; ne modifie pas les fichiers existants de `components/ui/`.
   - Corrige les écarts restants de la check-list (`asChild` → `render`, couleurs brutes → tokens…). Si une correction change le rendu (couleur, espacement, typographie, taille), l'utilisateur n'a pas validé ce rendu : après l'étape 4, montre-lui l'écran intégré (`pnpm --filter @payli/web dev` ou capture via le MCP Playwright, thèmes clair et sombre), en listant les corrections visuelles faites, et attends un nouveau « OK » avant de commiter. Une correction sans effet visuel (`asChild` → `render`, imports, types) ne demande pas de nouvelle validation.
   - Types des props : importe les types inférés depuis `@payli/contracts` au lieu des types recopiés.
   - Textes : déplace chaque texte visible dans `apps/web/messages/fr.json` (clés regroupées par écran) et lis-les avec `useTranslations` de `next-intl`.
4. **Conteneur :** crée `<feature-name>-container.tsx` qui récupère les données et passe données, états et callbacks aux props de la vue, sans toucher à son rendu. Il utilise le client typé `createApiClient` / `unwrap` de `@/lib/api` (contrats Zod de `packages/contracts`) avec des hooks **TanStack Query** (`useQuery` / `useMutation`) ; les erreurs sont traduites via `lib/errors.ts`. Si `@tanstack/react-query` n'est pas encore installé, installe-le et ajoute le `QueryClientProvider` dans le layout (vérifie l'API via le MCP `context7`). Crée ou relie la route `app/…/page.tsx` et active l'entrée correspondante de `components/app-sidebar.tsx` si elle existe.
5. **Tests :** fais passer sans le modifier le test E2E **Playwright** du ticket, commité au point 0 ou par `/implement` (règle « Tests d'abord » de `.claude/shared/common-rules.md`). Un E2E de user story encore en `test.fixme` ne compte pas : le ticket doit avoir au moins un test actif sur ses critères d'acceptation. Vérifie ensuite que `pnpm typecheck`, `pnpm lint` et `pnpm test` passent au vert. Lance aussi `pnpm test:e2e`, **sauf** si `/implement` t'appelle en MODE C depuis le worktree UI : Playwright y démarre l'API de ce worktree, qui n'a pas encore la route backend. Dans ce cas, `/implement` lance les tests E2E après la fusion, sur la branche finale (son Étape 4).

---

### Étape 6 : Faire vivre le design system & clôturer
1. Si l'écran a introduit un pattern réutilisable absent de `docs/design-system.md` (nouveau type de composant, nouvel état, nouvelle règle d'affichage), ajoute-le au document **dans le même commit** : c'est ce qui garde les écrans suivants homogènes.
2. Commite au format des Règles de livraison (`.claude/shared/common-rules.md`) : Conventional Commits, scope = identifiant du PRD, pied `Refs <ID-LINEAR>`, en anglais, **sans aucune ligne d'attribution**. Ce commit est le seul de l'écran : appelé par `/implement` (MODE B ou C), c'est toi qui commites, et `/implement` ne refait pas de commit derrière toi.
3. Indique l'URL du chat v0 validé (elle servira dans la description de la PR).
4. Si tu as été appelé par `/implement`, rends-lui la main. Sinon, ne pousse rien : propose à l'utilisateur de lancer la livraison (push, PR, statut Linear) selon l'Étape 5 de `/implement`.
