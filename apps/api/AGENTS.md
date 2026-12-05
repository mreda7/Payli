# apps/api — Hono API

Reference route: `src/company.ts`, with its tests in `src/company.test.ts`. Copy its shape.

## Shape of a route

```ts
export function featureRoutes({ auth, db }: FeatureDeps) {
  return new Hono<AuthEnv>()
    .use(requireAuth(auth)) // session → c.get('userId'), c.get('companyId')
    .post('/', validate('json', FeatureInputSchema), async (c) => {
      const companyId = c.get('companyId'); // never from the body, the query or a header
      const input = c.req.valid('json'); // already parsed by the contract schema
      // every query on tenant data: .where(and(eq(table.companyId, companyId), …))
      return c.json(result satisfies FeatureResponse, 201);
    });
}
```

- Routes are factories taking their dependencies (`auth`, `db`, external clients) and mounted in
  `src/app.ts` with `.route()`. Tests inject fakes through these dependencies.
- Every input (`json`, `query`, `param`) goes through `validate()` from `src/validation.ts` with a
  schema from `@payli/contracts`. Responses are typed with `satisfies <ContractType>`.
- The tenant comes from the session only. A resource of another company answers `404`, exactly as
  a missing one (`src/tenant.test.ts`), including reads by id.

## Errors

- Throw `new ApiError(status, code, message, { details, cause })` from `src/errors.ts`; the global
  handler sends `{ error: { code, message, details? } }`. `code` is an `ApiErrorCode` of
  `packages/contracts/src/api.ts`: add a new code there, never a string literal here.
- Messages are in French but the web app translates by `code`: never branch on a message.
- Unexpected errors are rethrown, not caught to answer 500 by hand.

## External calls

- Every outgoing `fetch` has a timeout (`signal: AbortSignal.timeout(ms)`, configurable through
  the factory) and maps any upstream failure to a contract error code (`503`), never a 500.
  Reference: `src/company-lookup.ts`.

## Data protection

- Never log or send to Sentry the NIR, a salary, an amount, or free text typed by a user (a
  company search may be a person's name): log durations, statuses and ids only.
- Sentry data goes through the allowlist of `packages/observability`; keep
  `src/sentry.canary.test.ts` passing.
- Critical flows are instrumented with Sentry, within the same allowlist.

## Runtime

- Node runs `src/*.ts` directly by stripping types (Playwright starts the API this way): only
  erasable TypeScript syntax, so no parameter properties, `enum` or `namespace` (`tsc` checks it
  with `erasableSyntaxOnly`). Local imports keep the `.ts` extension.

## Tests

- Vitest on PGlite through `src/testing.ts` and `src/testing-db.ts`: no Docker needed.
- Each new route has a tenant isolation test: two companies, neither can read nor modify the
  other's data, and a company id sent in the body, the query or a header is ignored
  (`describe('tenant isolation')` in `src/company.test.ts`).
