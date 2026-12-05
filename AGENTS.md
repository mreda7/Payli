# Payli

Payroll SaaS for French micro-businesses (1 to 5 employees). pnpm + Turborepo monorepo, Node ≥ 24,
TypeScript strict.

## Map

| Path                     | What                                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `apps/api`               | Hono API, Better Auth, Drizzle. Rules: `apps/api/AGENTS.md`                                                 |
| `apps/web`               | Next.js App Router, TanStack Query, next-intl, shadcn/ui `base-nova` (Base UI). Rules: `apps/web/AGENTS.md` |
| `packages/contracts`     | Zod schemas and types shared by the API and the web app (`Cents`, `Rate`, error codes)                      |
| `packages/db`            | Drizzle schema, SQL migrations with hand-written `.down.sql`                                                |
| `packages/observability` | Sentry setup and its PII filter                                                                             |
| `docs/`                  | Product vision, PRDs (`prd-validated.md`, `prd-copilot-validated.md`), `design-system.md`, `deploy.md`      |

## Commands

```bash
pnpm typecheck   # tsc in every package
pnpm lint        # ESLint, whole repository
pnpm test        # Vitest (the API tests run on PGlite: no Docker needed)
pnpm test:e2e    # Playwright: starts the API and the web app (Postgres from docker compose)
pnpm format      # Prettier (CI runs format:check)
pnpm db:generate # Drizzle migration after a schema change; write its .down.sql by hand
```

## Rules

- The rules for any change (Contract-First, tenant filter on `companyId`, integer `Cents`,
  language, PR size, commit format) are in `.claude/shared/common-rules.md`: read them, they are
  not repeated here.
- Where a tool can check a rule (`tsc`, ESLint, a test), the tool enforces it, not this file.
- The NIR, salaries and payroll amounts never reach a log, an error message sent to the client or
  Sentry.
