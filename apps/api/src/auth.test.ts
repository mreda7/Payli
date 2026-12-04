/**
 * Sign-up, sign-in, sign-out and `requireAuth` through the Hono app, with the real migrations
 * and Better Auth on an empty Postgres (PGlite).
 */
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { ApiErrorBodySchema, MeResponseSchema, ValidationIssueSchema } from '@payli/contracts';
import { schema } from '@payli/db';
import { migrateUp, migrationsFolder, truncateAll } from '@payli/db/testing';
import { getIsolationScope } from '@sentry/hono/node';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { createApp } from './app.ts';
import { createAuth } from './auth.ts';
import { TEST_SECRET } from './testing.ts';

const BASE = 'http://localhost:3001';
const SESSION_COOKIE = '__Secure-better-auth.session_token';
const password = 'correct-horse-battery-staple';

const pg = new PGlite();
const server = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0, maxConnections: 5 });
let sql: Sql;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  await server.start();
  sql = postgres(`postgres://postgres@${server.getServerConn()}/postgres`, {
    max: 1,
    onnotice: () => undefined,
  });
  await migrateUp(sql, migrationsFolder);
  const db = drizzle(sql, { schema, casing: 'snake_case' });
  const auth = createAuth({ db, secret: TEST_SECRET, baseURL: BASE });
  app = createApp({ auth, pingDb: () => Promise.resolve() });
});

afterAll(async () => {
  await sql.end();
  await server.stop();
  await pg.close();
});

beforeEach(async () => {
  await truncateAll(sql);
});

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return app.request(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE, ...headers },
    body: JSON.stringify(body),
  });
}

function signUp(overrides: Record<string, unknown> = {}) {
  return post('/api/auth/sign-up/email', {
    name: 'Alice Martin',
    email: 'alice@example.fr',
    password,
    companyName: 'Boulangerie Martin',
    ...overrides,
  });
}

/** `name=value` of the session cookie set by a response. */
function sessionCookie(res: Response): string {
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) throw new Error('No session cookie');
  return cookie.split(';')[0] ?? '';
}

function me(cookie?: string) {
  return app.request(`${BASE}/me`, cookie ? { headers: { cookie } } : {});
}

async function errorOf(res: Response) {
  return ApiErrorBodySchema.parse(await res.json()).error;
}

describe('sign-up', () => {
  it('creates the user and its company, and opens a session in a secure cookie', async () => {
    const res = await signUp({ email: 'Alice@Example.fr', companyName: '  Boulangerie Martin ' });

    expect(res.status).toBe(200);
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
    expect(cookie).toMatch(/; HttpOnly/i);
    expect(cookie).toMatch(/; Secure/i);
    expect(cookie).toMatch(/; SameSite=Lax/i);
    const [user] = await sql<{ email: string; company_id: string }[]>`
      select email, company_id from users`;
    const [company] = await sql<{ id: string; legal_name: string }[]>`
      select id, legal_name from companies`;
    expect(user).toEqual({ email: 'alice@example.fr', company_id: company?.id });
    expect(company?.legal_name).toBe('Boulangerie Martin');
  });

  it('refuses an invalid body with one issue per field, and creates nothing', async () => {
    const res = await signUp({ password: 'short', companyName: ' ' });

    expect(res.status).toBe(400);
    const error = await errorOf(res);
    expect(error.code).toBe('VALIDATION_ERROR');
    const issues = z.array(ValidationIssueSchema).parse(error.details);
    expect(issues.map((issue) => issue.path)).toEqual([['password'], ['companyName']]);
    const [counts] = await sql<{ n: number }[]>`
      select (select count(*)::int from users) + (select count(*)::int from companies) as n`;
    expect(counts?.n).toBe(0);
  });

  it('refuses a form-encoded body, which would skip validation', async () => {
    const res = await app.request(`${BASE}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE },
      body: new URLSearchParams({ name: 'A', email: 'a@example.fr', password }).toString(),
    });

    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe('VALIDATION_ERROR');
  });

  it('ignores a companyId sent by the client: a user cannot join another company', async () => {
    await signUp();
    const [victim] = await sql<{ id: string }[]>`select id from companies`;

    const res = await signUp({ email: 'mallory@example.fr', companyId: victim?.id });

    expect(res.status).toBe(200);
    const body = MeResponseSchema.parse(await (await me(sessionCookie(res))).json());
    expect(body.companyId).not.toBe(victim?.id);
  });

  // KNOWN LIMIT (BON-98), not a contract: this answer tells whether an email has an account. Hiding it
  // needs email verification at sign-up (no email sending in M0); until then, Better Auth's
  // rate limit (3 sign-ups per 10 s and per IP, in production) slows enumeration down. When
  // verification lands, this test must expect the same answer as for a new email.
  it('refuses an email already used, in any case, and creates nothing', async () => {
    await signUp();

    const res = await signUp({ email: 'ALICE@example.fr' });

    expect(res.status).toBe(422);
    expect(res.headers.getSetCookie().join()).not.toContain(SESSION_COOKIE);
    expect((await errorOf(res)).code).toBe('VALIDATION_ERROR');
    const [counts] = await sql<{ users: number; companies: number }[]>`
      select (select count(*)::int from users) as users,
             (select count(*)::int from companies) as companies`;
    expect(counts).toEqual({ users: 1, companies: 1 });
  });
});

describe('sign-in and sign-out', () => {
  it('signs in and gives a session that requireAuth accepts', async () => {
    await signUp();

    const res = await post('/api/auth/sign-in/email', { email: 'alice@example.fr', password });

    expect(res.status).toBe(200);
    expect((await me(sessionCookie(res))).status).toBe(200);
  });

  it('refuses a wrong password with 401 and Better Auth reason', async () => {
    await signUp();

    const res = await post('/api/auth/sign-in/email', {
      email: 'alice@example.fr',
      password: 'wrong-password',
    });

    expect(res.status).toBe(401);
    expect(await errorOf(res)).toMatchObject({
      code: 'UNAUTHORIZED',
      details: { reason: 'INVALID_EMAIL_OR_PASSWORD' },
    });
  });

  it('signs out: the session cookie is cleared and no longer accepted', async () => {
    const cookie = sessionCookie(await signUp());

    const res = await post('/api/auth/sign-out', {}, { cookie });

    expect(res.status).toBe(200);
    expect(res.headers.getSetCookie().join()).toMatch(new RegExp(`${SESSION_COOKIE}=;`));
    expect((await me(cookie)).status).toBe(401);
  });
});

describe('requireAuth', () => {
  it('answers 401 in the API error format without a session', async () => {
    const res = await me();

    expect(res.status).toBe(401);
    expect((await errorOf(res)).code).toBe('UNAUTHORIZED');
  });

  it('answers 401 for a forged session cookie', async () => {
    expect((await me(`${SESSION_COOKIE}=forged.value`)).status).toBe(401);
  });

  it('sets userId and companyId from the session, one company per user', async () => {
    const alice = sessionCookie(await signUp());
    const bob = sessionCookie(await signUp({ email: 'bob@example.fr', companyName: 'Bob SARL' }));

    const aliceMe = MeResponseSchema.parse(await (await me(alice)).json());
    const bobMe = MeResponseSchema.parse(await (await me(bob)).json());

    const rows = await sql<{ id: string; company_id: string }[]>`
      select id, company_id from users order by email`;
    expect(aliceMe).toEqual({ userId: rows[0]?.id, companyId: rows[0]?.company_id });
    expect(bobMe).toEqual({ userId: rows[1]?.id, companyId: rows[1]?.company_id });
    expect(aliceMe.companyId).not.toBe(bobMe.companyId);
  });

  it('tags Sentry events with the companyId', async () => {
    const cookie = sessionCookie(await signUp());

    const { companyId } = MeResponseSchema.parse(await (await me(cookie)).json());

    expect(getIsolationScope().getScopeData().tags).toMatchObject({ companyId });
  });
});

describe('auth routes', () => {
  it('answers 404 in the API error format for an unknown auth route', async () => {
    const res = await app.request(`${BASE}/api/auth/unknown`);

    expect(res.status).toBe(404);
    expect((await errorOf(res)).code).toBe('NOT_FOUND');
  });

  it('does not expose the Better Auth endpoints that have no schema here', async () => {
    const cookie = sessionCookie(await signUp());

    const res = await post('/api/auth/update-user', { name: '' }, { cookie });

    expect(res.status).toBe(404);
    const [user] = await sql<{ name: string }[]>`select name from users`;
    expect(user?.name).toBe('Alice Martin');
  });

  it('returns the current session from get-session', async () => {
    const cookie = sessionCookie(await signUp());

    const res = await app.request(`${BASE}/api/auth/get-session`, { headers: { cookie } });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { email: string } };
    expect(body.user.email).toBe('alice@example.fr');
  });
});
