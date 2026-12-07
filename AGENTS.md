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

- **Contract-First:** Zod schemas and shared types go in `packages/contracts` before any API or UI
  code that uses them.
- **Tenant:** every database query on customer data filters on the `companyId` of the session.
- **Payroll:** every financial or payroll calculation is a pure, deterministic function on integer
  `Cents`, with no AI logic.
- **Database:** a schema change updates the Drizzle tables and ships its reversible migration
  (`pnpm db:generate` above).
- **Language:** code comments are in English. User-facing text stays in French (UI, displayed
  error messages, PDF payslips, legal labels). Do not rewrite the French comments of a file the
  change does not otherwise touch.
- The NIR, salaries and payroll amounts never reach a log, an error message sent to the client or
  Sentry.
- Where a tool can check a rule (`tsc`, ESLint, a test), the tool enforces it, not this file.
- Delivery rules (PR size, commit format, pushes) are in `.claude/shared/common-rules.md`.
- Workflow decisions (tests first, reviewers, human checkpoints, risk-based approval) are in
  `docs/outillage-agentique.md`: change that document by PR before the skills that apply it.
