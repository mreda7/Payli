# apps/web — Next.js App Router

Reference screens: `components/auth/login-view.tsx` (view), `components/auth/login-container.tsx`
with `components/auth/use-auth-mutation.ts` (container), `app/(auth)/login/page.tsx` (page),
`app/(auth)/actions.ts` (Server Actions). The visual rules are in `docs/design-system.md`.

## React / Next

- **View / container split.** `components/<feature>/<feature>-view.tsx` is pure presentation:
  every piece of data, `isLoading`, `error` (already translated) and callback comes through an
  exported, typed `<Feature>ViewProps`, with data types inferred from `@payli/contracts`. No
  `fetch`, no server state, no hardcoded data in a view. `<feature>-container.tsx` gets the data
  and passes it to the view without changing its rendering.
- **Server Components by default.** A page (`app/**/page.tsx`) is an async Server Component that
  reads its params and renders the container. Add `'use client'` only to the component that needs
  state, effects or browser events.
- **The browser never calls the API.** `API_URL` is server-only. Reads go through a Server
  Component (`createSessionApiClient()` from `lib/session.ts`); writes, and reads triggered in the
  browser, go through a Server Action (`'use server'`) that calls the typed client
  (`createApiClient` / `unwrap` from `lib/api.ts`) and returns plain data.
- **TanStack Query** in client containers: `useMutation` for writes, `useQuery` for reads made in
  the browser, with the Server Action as `mutationFn` / `queryFn`. Query keys are built in a single
  module, `lib/query-keys.ts` (create it with the first `useQuery`), never written inline. No
  `useEffect` to load data.
- **Errors** are translated from the API `code` with `lib/errors.ts` (`describeError`), never from
  the API message.
- **Text** goes through `next-intl`: `useTranslations` / `getTranslations`, keys in
  `messages/fr.json` grouped by screen. French, informal "tu".
- **Base UI, not Radix.** shadcn/ui style `base-nova`: compose with the `render` prop
  (`<Button render={<Link href="/" />}>`). ESLint rejects `asChild` and `@radix-ui/*`. Never edit
  `components/ui/*` for one screen: add a component with
  `pnpm --filter @payli/web exec shadcn add <name>`.
- **Amounts** arrive as `Cents` from the API and are shown with `formatCents(amount, locale)` from
  `lib/format.ts`. The web app never computes an amount (ESLint rejects `toFixed`).
- **Typed routes** (`typedRoutes`): links and redirects use `Route` from `next`.

## Tests

- Pure helpers of `lib/` have Vitest tests next to them (`*.test.ts`).
- A new or changed user journey has its Playwright test in `e2e/` (`*.e2e.ts`, fixtures in
  `e2e/fixtures.ts`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
