/**
 * Tenant isolation: a session only ever reaches its own company's data, whatever the client
 * sends. No business route reads tenant data yet, so a test route stands for them, written as
 * every tenant route must be: `requireAuth`, then a query filtered on the session's `companyId`.
 * Another company's resource then answers 404, exactly as one that does not exist.
 */
import { randomUUID } from 'node:crypto';

import { ApiErrorBodySchema, MeResponseSchema } from '@payli/contracts';
import { schema } from '@payli/db';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createApp } from './app.ts';
import { requireAuth, type AuthEnv } from './auth.ts';
import { ApiError, errorHandler } from './errors.ts';
import { BASE, httpClient, startTestDb, type TestDb } from './testing-db.ts';
import { validate } from './validation.ts';

const CompanyResponseSchema = z.object({ id: z.uuid(), legalName: z.string() });

let testDb: TestDb;
let tenantApp: ReturnType<typeof createTenantApp>;
let api: ReturnType<typeof httpClient>;

/** The app, plus a test route: one company by id, scoped to the session's company. */
function createTenantApp({ auth, db }: TestDb) {
  const { companies } = schema;
  const scoped = new Hono<AuthEnv>()
    .use(requireAuth(auth))
    .get('/companies/:id', validate('param', z.object({ id: z.uuid() })), async (c) => {
      const [company] = await db
        .select({ id: companies.id, legalName: companies.legalName })
        .from(companies)
        .where(
          and(eq(companies.id, c.req.valid('param').id), eq(companies.id, c.get('companyId'))),
        );
      if (!company) throw new ApiError(404, 'NOT_FOUND', 'Entreprise introuvable');
      return c.json(company, 200);
    });
  return new Hono()
    .route('/', createApp({ auth, pingDb: () => Promise.resolve() }))
    .route('/', scoped)
    .onError(errorHandler);
}

beforeAll(async () => {
  testDb = await startTestDb();
  tenantApp = createTenantApp(testDb);
  api = httpClient(tenantApp, testDb.outbox);
});

afterAll(async () => {
  await testDb.stop();
});

beforeEach(async () => {
  await testDb.reset();
});

/** Signs up and verifies a user with its own company: its session cookie and company id. */
async function tenant(email: string, companyName: string) {
  const cookie = await api.signUpVerified({ email, companyName });
  const { companyId } = MeResponseSchema.parse(await (await api.get('/me', cookie)).json());
  return { cookie, companyId };
}

describe('tenant isolation', () => {
  let a: Awaited<ReturnType<typeof tenant>>;
  let b: Awaited<ReturnType<typeof tenant>>;

  beforeEach(async () => {
    a = await tenant('alice@example.fr', 'Boulangerie Martin');
    b = await tenant('bob@example.fr', 'Bob SARL');
  });

  it('lets a user read its own company', async () => {
    const res = await api.get(`/companies/${a.companyId}`, a.cookie);

    expect(res.status).toBe(200);
    expect(CompanyResponseSchema.parse(await res.json())).toEqual({
      id: a.companyId,
      legalName: 'Boulangerie Martin',
    });
  });

  it("answers 404 for another company's resource, in both directions", async () => {
    const aReadsB = await api.get(`/companies/${b.companyId}`, a.cookie);
    const bReadsA = await api.get(`/companies/${a.companyId}`, b.cookie);

    expect(aReadsB.status).toBe(404);
    expect(bReadsA.status).toBe(404);
    expect(ApiErrorBodySchema.parse(await aReadsB.json()).error.code).toBe('NOT_FOUND');
  });

  it('answers the same 404 as for a resource that does not exist: nothing leaks', async () => {
    const other = await api.get(`/companies/${b.companyId}`, a.cookie);
    const missing = await api.get(`/companies/${randomUUID()}`, a.cookie);

    expect(other.status).toBe(missing.status);
    expect(await other.json()).toEqual(await missing.json());
  });

  it('ignores a companyId sent in a header or the query: the session alone sets the tenant', async () => {
    const headers = { cookie: a.cookie, 'x-company-id': b.companyId };

    const meRes = await tenantApp.request(`${BASE}/me?companyId=${b.companyId}`, { headers });
    const companyRes = await tenantApp.request(
      `${BASE}/companies/${b.companyId}?companyId=${b.companyId}`,
      { headers },
    );

    expect(MeResponseSchema.parse(await meRes.json()).companyId).toBe(a.companyId);
    expect(companyRes.status).toBe(404);
  });

  it('answers 401 on the tenant route without a session', async () => {
    const res = await api.get(`/companies/${a.companyId}`);

    expect(res.status).toBe(401);
  });
});
