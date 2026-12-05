/**
 * Sign-up, sign-in, sign-out and `requireAuth` through the Hono app, with the real migrations
 * and Better Auth on an empty Postgres (PGlite).
 */
import { randomUUID } from 'node:crypto';

import {
  ApiErrorBodySchema,
  MeResponseSchema,
  SignUpResponseSchema,
  ValidationIssueSchema,
  VerifyEmailResponseSchema,
} from '@payli/contracts';
import { getIsolationScope } from '@sentry/hono/node';
import type { Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { createApp } from './app.ts';
import { createAuth } from './auth.ts';
import { TEST_SECRET, WEB_URL } from './testing.ts';
import {
  BASE,
  PASSWORD as password,
  SESSION_COOKIE,
  httpClient,
  sessionCookie,
  startTestDb,
  verificationToken,
  waitForEmail,
  type TestDb,
} from './testing-db.ts';

let testDb: TestDb;
let sql: Sql;
let app: ReturnType<typeof createApp>;
let client: ReturnType<typeof httpClient>;

beforeAll(async () => {
  testDb = await startTestDb();
  sql = testDb.sql;
  app = createApp({ auth: testDb.auth, pingDb: () => Promise.resolve() });
  client = httpClient(app, testDb.outbox);
});

afterAll(async () => {
  await testDb.stop();
});

beforeEach(async () => {
  await testDb.reset();
});

const post: ReturnType<typeof httpClient>['post'] = (...args) => client.post(...args);
const signUp: ReturnType<typeof httpClient>['signUp'] = (...args) => client.signUp(...args);
const signUpVerified: ReturnType<typeof httpClient>['signUpVerified'] = (...args) =>
  client.signUpVerified(...args);
const me = (cookie?: string) => client.get('/me', cookie);
const emailTo = (to: string, count?: number) => waitForEmail(testDb.outbox, to, count);
function noSessionCookie(res: Response) {
  expect(res.headers.getSetCookie().join()).not.toContain(SESSION_COOKIE);
}

async function errorOf(res: Response) {
  return ApiErrorBodySchema.parse(await res.json()).error;
}

describe('sign-up', () => {
  it('creates the user and its company, unverified, and opens no session', async () => {
    const res = await signUp({ email: 'Alice@Example.fr', companyName: '  Boulangerie Martin ' });

    expect(res.status).toBe(200);
    expect(SignUpResponseSchema.parse(await res.json())).toEqual({
      status: 'verification_email_sent',
    });
    noSessionCookie(res);
    const [user] = await sql<{ email: string; company_id: string; email_verified: boolean }[]>`
      select email, company_id, email_verified from users`;
    const [company] = await sql<{ id: string; legal_name: string }[]>`
      select id, legal_name from companies`;
    expect(user).toEqual({
      email: 'alice@example.fr',
      company_id: company?.id,
      email_verified: false,
    });
    expect(company?.legal_name).toBe('Boulangerie Martin');
  });

  it('sends a verification link to the web app, valid for 1 hour', async () => {
    await signUp();

    const message = await emailTo('alice@example.fr');
    expect(message.subject).toBe('Confirme ton adresse e-mail Payli');
    expect(message.text).toContain(`${WEB_URL}/verify-email?token=`);
    expect(message.text).toContain('1 heure');
    expect(verificationToken(message)).toBeTruthy();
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

    const cookie = await signUpVerified({ email: 'mallory@example.fr', companyId: victim?.id });

    const body = MeResponseSchema.parse(await (await me(cookie)).json());
    expect(body.companyId).not.toBe(victim?.id);
  });

  // Enumeration protection: the answer for a taken email is the one for a new email.
  it('answers an email already used, in any case, as a new one, and creates nothing', async () => {
    const fresh = await signUp();
    await emailTo('alice@example.fr');

    const taken = await signUp({ email: 'ALICE@example.fr', companyName: 'Autre SARL' });

    expect(taken.status).toBe(fresh.status);
    expect(await taken.json()).toEqual(await fresh.json());
    noSessionCookie(taken);
    const [counts] = await sql<{ users: number; companies: number }[]>`
      select (select count(*)::int from users) as users,
             (select count(*)::int from companies) as companies`;
    expect(counts).toEqual({ users: 1, companies: 1 });
  });

  it("tells a taken email's owner about the attempt, without a verification link", async () => {
    await signUp();
    await emailTo('alice@example.fr');

    await signUp({ email: 'ALICE@example.fr' });

    const message = await emailTo('alice@example.fr', 2);
    expect(message.subject).toBe("Tentative d'inscription avec ton adresse e-mail");
    expect(message.text).toContain(`${WEB_URL}/login`);
    expect(message.text).not.toContain('verify-email');
    expect(verificationToken(message)).toBeUndefined();
  });

  it('still answers 200 when the email cannot be sent', async () => {
    const failing = createAuth({
      db: testDb.db,
      secret: TEST_SECRET,
      baseURL: BASE,
      webUrl: WEB_URL,
      emailSender: { send: () => Promise.reject(new Error('provider down')) },
    });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      const res = await httpClient(
        createApp({ auth: failing, pingDb: () => Promise.resolve() }),
      ).signUp();

      expect(res.status).toBe(200);
      await vi.waitFor(() => {
        expect(errors).toHaveBeenCalledWith('Email not sent', expect.any(Error));
      });
    } finally {
      errors.mockRestore();
    }
  });
});

describe('email verification', () => {
  it('refuses sign-in before verification with 403 EMAIL_NOT_VERIFIED, and sends a new link', async () => {
    await signUp();
    await emailTo('alice@example.fr');

    const res = await client.signIn('alice@example.fr');

    expect(res.status).toBe(403);
    expect((await errorOf(res)).details).toEqual({ reason: 'EMAIL_NOT_VERIFIED' });
    noSessionCookie(res);
    expect(verificationToken(await emailTo('alice@example.fr', 2))).toBeTruthy();
  });

  it('refuses a wrong password on an unverified account with 401, and sends nothing', async () => {
    await signUp();
    await emailTo('alice@example.fr');

    const res = await client.signIn('alice@example.fr', 'wrong-password');

    expect(res.status).toBe(401);
    expect((await errorOf(res)).details).toEqual({ reason: 'INVALID_EMAIL_OR_PASSWORD' });
    // The memory sender records synchronously, before Better Auth answers.
    expect(testDb.outbox).toHaveLength(1);
  });

  it('verifies the email with a valid token, opening no session; sign-in then works', async () => {
    await signUp();
    const token = verificationToken(await emailTo('alice@example.fr')) ?? '';

    const res = await client.verifyEmail(token);

    expect(res.status).toBe(200);
    expect(VerifyEmailResponseSchema.parse(await res.json())).toEqual({ status: 'verified' });
    noSessionCookie(res);
    const [user] = await sql<{ email_verified: boolean }[]>`select email_verified from users`;
    expect(user?.email_verified).toBe(true);
    expect((await client.signIn('alice@example.fr')).status).toBe(200);
  });

  it('answers 200 again when the email is verified twice', async () => {
    await signUp();
    const token = verificationToken(await emailTo('alice@example.fr')) ?? '';
    await client.verifyEmail(token);

    const res = await client.verifyEmail(token);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'verified' });
  });

  it('refuses an invalid token with 401 INVALID_TOKEN', async () => {
    const res = await client.verifyEmail('not-a-token');

    expect(res.status).toBe(401);
    expect(await errorOf(res)).toMatchObject({
      code: 'UNAUTHORIZED',
      details: { reason: 'INVALID_TOKEN' },
    });
  });

  it('refuses a missing token with 400 VALIDATION_ERROR', async () => {
    const res = await client.get('/api/auth/verify-email');

    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe('VALIDATION_ERROR');
  });
});

describe('resend verification', () => {
  const resend = async (email: string) =>
    await post('/api/auth/send-verification-email', { email });

  it('answers alike for an unknown, a verified and an unverified email; only the last gets a link', async () => {
    await signUpVerified({ email: 'bob@example.fr', companyName: 'Bob SARL' });
    await signUp();
    await emailTo('alice@example.fr');

    // In parallel: Better Auth answers in 500 ms at least.
    const responses = await Promise.all(
      ['nobody@example.fr', 'bob@example.fr', 'alice@example.fr'].map(resend),
    );

    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: 'verification_email_sent' });
      noSessionCookie(res);
    }
    const resent = await emailTo('alice@example.fr', 2);
    expect(verificationToken(resent)).toBeTruthy();
    expect(testDb.outbox.filter((m) => m.to === 'bob@example.fr')).toHaveLength(1);
    expect(testDb.outbox.some((m) => m.to === 'nobody@example.fr')).toBe(false);
  });

  it('answers alike with a session too: the cookie is not forwarded to Better Auth', async () => {
    const bob = await signUpVerified({ email: 'bob@example.fr', companyName: 'Bob SARL' });
    await signUp();
    await emailTo('alice@example.fr');

    // Bob's session, asking for another address and for his own, already verified one.
    const responses = await Promise.all(
      ['alice@example.fr', 'bob@example.fr'].map(
        async (email) =>
          await post('/api/auth/send-verification-email', { email }, { cookie: bob }),
      ),
    );

    for (const res of responses) {
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ status: 'verification_email_sent' });
    }
    expect(verificationToken(await emailTo('alice@example.fr', 2))).toBeTruthy();
    expect(testDb.outbox.filter((m) => m.to === 'bob@example.fr')).toHaveLength(1);
  });

  it('sends a link that verifies the account, after the first one; sign-in then works', async () => {
    await signUp();
    await emailTo('alice@example.fr');

    expect((await resend('alice@example.fr')).status).toBe(200);

    const token = verificationToken(await emailTo('alice@example.fr', 2)) ?? '';
    expect((await client.verifyEmail(token)).status).toBe(200);
    expect((await client.signIn('alice@example.fr')).status).toBe(200);
  });

  it('refuses an invalid email with 400 VALIDATION_ERROR, and sends nothing', async () => {
    const res = await resend('not-an-email');

    expect(res.status).toBe(400);
    expect((await errorOf(res)).code).toBe('VALIDATION_ERROR');
    expect(testDb.outbox).toHaveLength(0);
  });
});

describe('sign-in and sign-out', () => {
  it('signs in after verification: a secure session cookie, for the same user and company', async () => {
    const firstCookie = await signUpVerified();
    const signedUp = MeResponseSchema.parse(await (await me(firstCookie)).json());

    const res = await client.signIn('alice@example.fr');

    expect(res.status).toBe(200);
    const setCookie = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
    expect(setCookie).toMatch(/; HttpOnly/i);
    expect(setCookie).toMatch(/; Secure/i);
    expect(setCookie).toMatch(/; SameSite=Lax/i);
    const cookie = sessionCookie(res);
    expect(cookie).not.toBe(firstCookie);
    const meRes = await me(cookie);
    expect(meRes.status).toBe(200);
    expect(MeResponseSchema.parse(await meRes.json())).toEqual(signedUp);
    const session = await client.get('/api/auth/get-session', cookie);
    expect(((await session.json()) as { user: { email: string } }).user.email).toBe(
      'alice@example.fr',
    );
  });

  it('refuses a wrong password with 401 and Better Auth reason', async () => {
    await signUpVerified();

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
    const cookie = await signUpVerified();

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

  // Guard for every route added later: only /health and the auth routes are public.
  // Hono lists app.all() endpoints and app.use() middleware alike under method ALL; middleware
  // paths end with a wildcard, so an ALL entry without one is an endpoint, probed per method.
  it('answers 401 without a session on every route outside the public ones', async () => {
    const isPublic = (path: string) => path === '/health' || path.startsWith('/api/auth/');
    const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
    const probes = new Set(
      app.routes
        .filter((r) => !isPublic(r.path) && !(r.method === 'ALL' && r.path.includes('*')))
        .flatMap((r) => (r.method === 'ALL' ? methods : [r.method]).map((m) => `${m} ${r.path}`)),
    );
    expect(probes.has('GET /me')).toBe(true);

    for (const probe of probes) {
      const [method, path = ''] = probe.split(' ');
      const url = `${BASE}${path.replace(/:\w+/g, randomUUID())}`;
      const res = await app.request(url, { method, headers: { origin: BASE } });
      expect(res.status, probe).toBe(401);
    }
  });

  it('sets userId and companyId from the session, one company per user', async () => {
    const alice = await signUpVerified();
    const bob = await signUpVerified({ email: 'bob@example.fr', companyName: 'Bob SARL' });

    const aliceMe = MeResponseSchema.parse(await (await me(alice)).json());
    const bobMe = MeResponseSchema.parse(await (await me(bob)).json());

    const rows = await sql<{ id: string; company_id: string }[]>`
      select id, company_id from users order by email`;
    expect(aliceMe).toEqual({ userId: rows[0]?.id, companyId: rows[0]?.company_id });
    expect(bobMe).toEqual({ userId: rows[1]?.id, companyId: rows[1]?.company_id });
    expect(aliceMe.companyId).not.toBe(bobMe.companyId);
  });

  it('tags Sentry events with the companyId', async () => {
    const cookie = await signUpVerified();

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
    const cookie = await signUpVerified();

    const res = await post('/api/auth/update-user', { name: '' }, { cookie });

    expect(res.status).toBe(404);
    const [user] = await sql<{ name: string }[]>`select name from users`;
    expect(user?.name).toBe('Alice Martin');
  });

  it('returns the current session from get-session', async () => {
    const cookie = await signUpVerified();

    const res = await app.request(`${BASE}/api/auth/get-session`, { headers: { cookie } });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { email: string } };
    expect(body.user.email).toBe('alice@example.fr');
  });
});
