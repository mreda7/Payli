# Payli

Logiciel de paie pour les micro-entreprises françaises (1 à 5 salariés). Monorepo pnpm +
Turborepo : API Hono (`apps/api`), application Next.js (`apps/web`), paquets partagés
(`packages/*`). Carte du dépôt et règles : [`AGENTS.md`](AGENTS.md).

## Reprendre le développement sur un nouveau Mac

### 1. Outils

```bash
# Homebrew (si absent) : https://brew.sh
brew install git gh fnm
brew install --cask docker   # ou OrbStack : brew install --cask orbstack

# Node : la version est fixée dans .nvmrc
echo 'eval "$(fnm env --use-on-cd --shell zsh)"' >> ~/.zshrc && source ~/.zshrc

# pnpm : la version est fixée par le champ packageManager du package.json
corepack enable
```

Lancer Docker Desktop (ou OrbStack) une fois pour démarrer le moteur.

### 2. Accès GitHub et dépôt

```bash
gh auth login                 # choisir SSH : gh crée et envoie la clé si besoin
git config --global user.name "Prénom Nom"
git config --global user.email "adresse@exemple.com"

gh repo clone mreda7/Payli ~/dev/payli
cd ~/dev/payli
fnm install && fnm use        # lit .nvmrc
pnpm install
```

### 3. Variables d'environnement

```bash
cp .env.example .env
# BETTER_AUTH_SECRET est obligatoire (32 caractères au moins) :
sed -i '' "s|^BETTER_AUTH_SECRET=.*|BETTER_AUTH_SECRET=$(openssl rand -base64 32)|" .env
```

Les autres valeurs de `.env.example` conviennent au dev local. Sentry reste désactivé tant que
`SENTRY_DSN` est vide.

### 4. Base de données

```bash
docker compose up -d postgres   # Postgres 18 sur localhost:5432 (payli / payli)
pnpm db:migrate
```

La base des tests E2E (`payli_e2e`) est créée automatiquement par Playwright.

### 5. Lancer l'application

```bash
pnpm dev   # API sur http://localhost:3001, web sur http://localhost:3000
```

### 6. Vérifier l'installation

```bash
pnpm typecheck && pnpm lint && pnpm test   # tests API sur PGlite, sans Docker
pnpm --filter @payli/web exec playwright install chromium
pnpm test:e2e                              # ports 3100 à 3102, Postgres requis
```

Pour utiliser Google Chrome déjà installé au lieu du Chromium de Playwright :
`PLAYWRIGHT_CHANNEL=chrome pnpm test:e2e`.

### 7. Outillage agentique (Claude Code)

- Installer Claude Code et l'extension VS Code, puis se connecter.
- Les agents et skills du projet sont versionnés dans `.claude/` : rien à copier.
- `.mcp.json` n'est **pas** versionné (il contient des clés) : le recréer à la racine.

```json
{
  "mcpServers": {
    "linear": { "type": "http", "url": "https://mcp.linear.app/mcp" },
    "context7": {
      "type": "http",
      "url": "https://mcp.context7.com/mcp",
      "headers": { "CONTEXT7_API_KEY": "<clé Context7>" }
    },
    "v0": { "command": "npx", "args": ["-y", "mcp-remote", "https://v0.app/api/mcp"] }
  }
}
```

Au premier lancement, Claude Code demande d'approuver ces serveurs ; Linear et v0
s'authentifient par navigateur (`/mcp`). La mémoire de Claude Code
(`~/.claude/projects/…/memory/`) est locale à la machine : la copier depuis l'ancien Mac pour
la conserver.

Méthode de travail : [`docs/outillage-agentique.md`](docs/outillage-agentique.md) et
[`.claude/shared/common-rules.md`](.claude/shared/common-rules.md).

## Commandes courantes

| Commande           | Effet                                                                    |
| ------------------ | ------------------------------------------------------------------------ |
| `pnpm dev`         | API et web en mode watch                                                 |
| `pnpm typecheck`   | `tsc` dans chaque paquet                                                 |
| `pnpm lint`        | ESLint sur tout le dépôt                                                 |
| `pnpm format`      | Prettier (la CI lance `format:check`)                                    |
| `pnpm test`        | Vitest                                                                   |
| `pnpm test:e2e`    | Playwright (démarre l'API et le web, Postgres requis)                    |
| `pnpm db:generate` | Migration après un changement de schéma (`.down.sql` à écrire à la main) |
| `pnpm db:migrate`  | Applique les migrations                                                  |

Détails des migrations : [`packages/db/README.md`](packages/db/README.md). Déploiement :
[`docs/deploy.md`](docs/deploy.md).
