import type { HealthResponse, MeResponse } from '@payli/contracts';
import type { schema } from '@payli/db';
import { getClient, sentry } from '@sentry/hono/node';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { Hono } from 'hono';

import { authRoutes, requireAuth, type Auth } from './auth.ts';
import type { CompanyLookup } from './company-lookup.ts';
import { companyRoutes, type HasClosedCampaign } from './company.ts';
import { employeeRoutes } from './employee.ts';
import { ApiError, errorHandler, notFoundHandler } from './errors.ts';

export interface AppDeps {
  /** Better Auth instance (`createAuth`). */
  auth: Auth;
  /** Drizzle client on the application database (`createDb().db`). */
  db: PostgresJsDatabase<typeof schema>;
  /** Vérifie que la base répond (`createDb().ping`). */
  pingDb: () => Promise<void>;
  /** Délai maximal du ping de la base dans `/health`. 2 s par défaut. */
  healthTimeoutMs?: number;
  /** Whether a company has a closed payroll campaign. None can be closed before M4. */
  hasClosedCampaign?: HasClosedCampaign;
  /** Public company directory search. Defaults to the DINUM API (`COMPANY_LOOKUP_BASE_URL`). */
  companyLookup?: CompanyLookup;
  /** The clock of the employee routes. Defaults to the system time. */
  now?: () => Date;
}

async function withTimeout(promise: Promise<void>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Délai dépassé (${String(ms)} ms)`));
    }, ms);
  });
  try {
    await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export function createApp({
  auth,
  db,
  pingDb,
  healthTimeoutMs = 2_000,
  hasClosedCampaign,
  companyLookup,
  now,
}: AppDeps) {
  const app = new Hono();
  // Before the routes: traces each request (continuing the caller's trace from the
  // sentry-trace and baggage headers) and reports 5xx errors. Only once Sentry is on.
  if (getClient()) app.use(sentry(app));

  const routes = app
    .get('/health', async (c) => {
      try {
        await withTimeout(pingDb(), healthTimeoutMs);
      } catch (cause) {
        console.error('Healthcheck : base de données injoignable', cause);
        throw new ApiError(503, 'SERVICE_UNAVAILABLE', 'Base de données injoignable', { cause });
      }
      return c.json({ status: 'ok', db: 'ok' } satisfies HealthResponse, 200);
    })
    .route('/api/auth', authRoutes(auth))
    .get('/me', requireAuth(auth), (c) =>
      c.json({ userId: c.get('userId'), companyId: c.get('companyId') } satisfies MeResponse, 200),
    )
    .route('/company', companyRoutes({ auth, db, hasClosedCampaign, companyLookup }))
    .route('/employees', employeeRoutes({ auth, db, now }));

  routes.onError(errorHandler);
  routes.notFound(notFoundHandler);
  return routes;
}

export type AppType = ReturnType<typeof createApp>;
