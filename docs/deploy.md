# Deployment

The web app and the API run on **Scaleway Serverless Containers** (Paris, `fr-par`). The
database is on **Neon** for now (AWS Frankfurt), then moves to Scaleway before the first real
customer data.

| Environment | When                                                     | Containers                           | Database                       |
| ----------- | -------------------------------------------------------- | ------------------------------------ | ------------------------------ |
| Preview     | Each pull request to `main`, once CI passes              | `payli-api-pr-N`, `payli-web-pr-N`   | Neon branch `preview/pr-N`     |
| Production  | Each push to `main`, once CI passes                      | `payli-api`, `payli-web`             | `DATABASE_URL` secret          |

> [!IMPORTANT]
> Neon is a US company. Until production moves to Scaleway, the database holds **fake data
> only**: no real NIR, salary or employee.

## How a deployment runs

`.github/workflows/deploy.yml`, called by CI: in production after lint, tests and E2E; for a
preview alongside them, so a preview may run a commit whose tests then fail:

1. Builds the `api` and `web` images from the `Dockerfile` and pushes them to the Scaleway
   registry, tagged with the commit SHA. In production, the web build also creates the Sentry
   release and uploads the source maps.
2. Applies the migrations (`pnpm db:migrate`). For a preview, first creates the Neon branch
   on the first deployment, then resets it to its empty parent on every deployment: a
   migration regenerated in the pull request applies cleanly, and the preview data is lost.
3. Updates the API container, checks `/health`, then updates the web container with the API
   URL and checks its home page (`scripts/deploy/deploy.sh`).
4. In production, tags the images `deployed-<sha>`, the only ones a rollback accepts. For a
   preview, writes the URL in a comment on the pull request.

When the pull request closes, `preview-cleanup.yml` deletes its containers and its branch.

A ticket pull request into its user story branch (`us/…`) gets no preview: the user story is
tested on the preview of its final pull request to `main`. With the `PREVIEW_ENABLED` variable
set to `false`, no pull request gets a preview, nor the UI/UX review that browses it; production
is unchanged.

Containers scale to zero when idle: no traffic costs nothing, and the first request after a
pause takes a few seconds.

## One-time setup

Until the `DEPLOY_ENABLED` variable is `true`, the deployment jobs are skipped.

### Scaleway

Preview and production live in **two Scaleway projects**, each with its own key. Previews run
the code of a pull request, so their key must never reach production containers, images or
secrets.

For each project (`payli-preview`, `payli-production`):

1. Create a **Container Registry** namespace (`fr-par`, private) and a **Serverless
   Containers** namespace (`fr-par`).
2. Create an IAM application with full access to Serverless Containers and Container
   Registry **in this project only**, then an API key for it.

### Neon

Two Neon projects, in the **AWS Europe Central (Frankfurt)** region, with Postgres 18 if
available (the version of CI and `docker-compose.yml`):

1. **`payli-production`**: its default branch is the production database. Copy its **direct**
   connection string (host without `-pooler`) and set `?sslmode=verify-full`, which checks the
   server certificate (`require` only encrypts). It becomes the production `DATABASE_URL`. No
   API key of this project goes to GitHub.
2. **`payli-preview`**: previews are branches of its default branch, which stays empty, so they
   start empty. Create an API key **scoped to this project only**: pull request code receives
   it, and it cannot reach the production project.

### GitHub

Settings → Environments:

- `preview`: no rule.
- `production`: deployment branch `main` only (Deployment branches and tags → Selected
  branches and tags). Only workflows running on `main` can then read its secrets: a pull
  request cannot, even if its code names this environment.

On a private repository, environments need GitHub Pro at least. Required reviewers need
GitHub Enterprise, so production has no approval step: squash-merging into `main` is the
human approval.

Scaleway credentials and resources are set **in each environment**, with the values of its own
project:

| Name                         | Kind     | Value                                      |
| ---------------------------- | -------- | ------------------------------------------ |
| `SCW_ACCESS_KEY`             | secret   | API key of the project                     |
| `SCW_SECRET_KEY`             | secret   | API key of the project                     |
| `SCW_DEFAULT_PROJECT_ID`     | variable | Project ID                                 |
| `SCW_REGISTRY`               | variable | `rg.fr-par.scw.cloud/<registry namespace>` |
| `SCW_CONTAINER_NAMESPACE_ID` | variable | Serverless Containers namespace ID         |

Plus, per environment or for the repository:

| Name                          | Kind                | Where        | Value                                         |
| ----------------------------- | ------------------- | ------------ | --------------------------------------------- |
| `NEON_API_KEY`                | secret              | `preview`    | API key scoped to `payli-preview`             |
| `NEON_PROJECT_ID`             | variable            | `preview`    | ID of `payli-preview`                         |
| `DATABASE_URL`                | secret              | `production` | Direct connection string, `sslmode=verify-full` |
| `BETTER_AUTH_SECRET`          | secret              | `preview` and `production` | Signs session cookies: `openssl rand -base64 32`, a different value per environment |
| `SCW_DEFAULT_ORGANIZATION_ID` | variable            | repository   | Scaleway organization ID                      |
| `SENTRY_DSN`                  | variable (optional) | repository   | EU DSN, as in `.env.example`                  |
| `SENTRY_TRACES_SAMPLE_RATE`   | variable (optional) | repository   | From 0 to 1                                   |
| `DEPLOY_ENABLED`              | variable            | repository   | `true` once everything above is set           |
| `PREVIEW_ENABLED`             | variable (optional) | repository   | `false` skips the previews; absent, they run  |

`SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT_WEB` are already set for the Sentry
release.

The UI/UX review of the preview (`ui-review` job of `ci.yml`) needs two repository secrets.
Without them the job fails, without blocking the merge:

| Name                      | Value                                                        |
| ------------------------- | ------------------------------------------------------------ |
| `CLAUDE_CODE_OAUTH_TOKEN` | Token printed by `claude setup-token`                        |
| `LINEAR_API_KEY`          | Linear personal API key (Settings → Security & access), to read the ticket |

`BETTER_AUTH_URL` is not a secret to set: `scripts/deploy/deploy.sh` gives the API its own public
`https` URL. Without it, Better Auth infers `http://` behind Scaleway's proxy and refuses the web
app's sign-up and log-in with a 403.

Set the secrets with `gh secret set NAME` (add `--env production` or `--env preview` for an
environment), which reads the value without echoing it, and the variables with
`gh variable set NAME`.

## Rollback

Actions → **Rollback production** → Run workflow, from `main`. Only people with write access
to the repository can start it, and the `production` environment only accepts `main`. The
rollback ignores `DEPLOY_ENABLED` on purpose: it is the emergency exit.

- `sha`: full SHA of the `main` commit to restore. The workflow checks that the commit is on
  `main`, then deploys its `deployed-<sha>` images. A production deployment adds these tags
  only once its containers pass their checks, so a release that failed cannot be restored.
- `keep_migrations` (optional): number of migrations to keep. The workflow runs
  `pnpm db:rollback --to N` after putting back the earlier images. Leave it empty when the
  bad release added no migration, or when its migrations are additive.

A rollback that reverts migrations can delete data (dropped columns or tables). In production,
prefer a new corrective migration when the data matters (`packages/db/README.md`).

## Switching the database provider

The code only reads a Postgres URL ([client.ts](../packages/db/src/client.ts)). The places to
change are marked `DATABASE PROVIDER` in the repository.

**Production** (Neon → Scaleway Managed Database for PostgreSQL, or any Postgres):

1. Create the database at Scaleway (Paris), Postgres 18.
2. Copy the data: `pg_dump` from Neon, `pg_restore` into Scaleway. With fake data only,
   starting empty is simpler: the next deployment applies the migrations.
3. Replace the `DATABASE_URL` secret of the `production` environment: direct connection,
   `sslmode=verify-full`. Nothing else changes for production, as long as the certificate of
   the database is signed by a public authority.

If it is signed by the provider's own authority, keep `verify-full` and give the client that
authority instead of going back to `require`: `sslrootcert=<path>` in the URL, with the
certificate at that path **wherever the URL is used**. That means the API image, and the
runners of `deploy.yml` (migrations) and `rollback.yml` (migration revert), for instance
written from a secret before those steps.

**Previews**:

1. In `deploy.yml`, replace the "Preview database (Neon branch)" and "Empty the preview
   database (Neon branch reset)" steps with one that (re)creates an empty database for the
   pull request on every deployment and exposes its URL as `db_url` (step id `neon`), for
   instance with the `scw` CLI, already installed in the job.
2. In `preview-cleanup.yml`, replace the "Delete the database (Neon branch)" step with the
   matching deletion.
3. Remove `NEON_API_KEY` and `NEON_PROJECT_ID`, then delete both Neon projects.
