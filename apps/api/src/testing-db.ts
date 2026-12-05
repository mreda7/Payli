/**
 * Test helpers for the API on a real database: an empty Postgres (PGlite) with the real
 * migrations, Better Auth configured as in production, and HTTP helpers to sign up and sign in.
 * Never imported by the application code.
 */
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { schema } from '@payli/db';
import { migrateUp, migrationsFolder, truncateAll } from '@payli/db/testing';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import { vi } from 'vitest';

import { createAuth, type Auth } from './auth.ts';
import { memoryEmailSender, type EmailMessage } from './email.ts';
import { TEST_SECRET, WEB_URL } from './testing.ts';

export const BASE = 'http://localhost:3001';
export const SESSION_COOKIE = '__Secure-better-auth.session_token';
export const PASSWORD = 'correct-horse-battery-staple';

export interface TestDb {
  sql: Sql;
  db: PostgresJsDatabase<typeof schema>;
  auth: Auth;
  /** Emails sent by Better Auth, in order. */
  outbox: EmailMessage[];
  /** Empties every table and the outbox every table, migrations kept: call it in `beforeEach`. */
  reset: () => Promise<void>;
  /** Closes the connection and the database: call it in `afterAll`. */
  stop: () => Promise<void>;
}

/** Starts an empty, migrated Postgres and a Better Auth instance on it. */
export async function startTestDb(): Promise<TestDb> {
  const pg = new PGlite();
  const server = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0, maxConnections: 5 });
  await server.start();
  const sql = postgres(`postgres://postgres@${server.getServerConn()}/postgres`, {
    max: 1,
    onnotice: () => undefined,
  });
  await migrateUp(sql, migrationsFolder);
  const db = drizzle(sql, { schema, casing: 'snake_case' });
  const emailSender = memoryEmailSender();
  return {
    sql,
    db,
    auth: createAuth({ db, secret: TEST_SECRET, baseURL: BASE, emailSender, webUrl: WEB_URL }),
    outbox: emailSender.messages,
    reset: async () => {
      emailSender.messages.length = 0;
      await truncateAll(sql);
    },
    stop: async () => {
      await sql.end();
      await server.stop();
      await pg.close();
    },
  };
}

/** Anything that answers a request like `Hono#request`. */
interface Requester {
  request: (input: string, init?: RequestInit) => Response | Promise<Response>;
}

const VERIFY_LINK = new RegExp(`^${WEB_URL}/verify-email\\?token=(\\S+)$`, 'm');

/** Token of the verification link in a message, if any. */
export function verificationToken(message: EmailMessage): string | undefined {
  const token = VERIFY_LINK.exec(message.text)?.[1];
  return token && decodeURIComponent(token);
}

/** Waits for the `count`-th email sent to `to` (emails are sent without being awaited). */
export function waitForEmail(outbox: EmailMessage[], to: string, count = 1): Promise<EmailMessage> {
  return vi.waitFor(() => {
    const message = outbox.filter((m) => m.to === to)[count - 1];
    if (!message) throw new Error(`No email #${String(count)} to ${to}`);
    return message;
  });
}

/**
 * HTTP helpers on an app, every request sent from the API's own origin. With an `outbox`,
 * `signUpVerified` signs up, verifies the email through its link, signs in, and returns the
 * session cookie.
 */
export function httpClient(app: Requester, outbox?: EmailMessage[]) {
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    app.request(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE, ...headers },
      body: JSON.stringify(body),
    });
  const get = (path: string, cookie?: string) =>
    app.request(`${BASE}${path}`, cookie ? { headers: { cookie } } : {});
  const signUp = (overrides: Record<string, unknown> = {}) =>
    post('/api/auth/sign-up/email', {
      name: 'Alice Martin',
      email: 'alice@example.fr',
      password: PASSWORD,
      companyName: 'Boulangerie Martin',
      ...overrides,
    });
  const signIn = (email: string, password = PASSWORD) =>
    post('/api/auth/sign-in/email', { email, password });
  const verifyEmail = (token: string) =>
    get(`/api/auth/verify-email?token=${encodeURIComponent(token)}`);
  return {
    post,
    get,
    signUp,
    signIn,
    verifyEmail,
    signUpVerified: async (overrides: { email?: string; [key: string]: unknown } = {}) => {
      if (!outbox) throw new Error('signUpVerified needs the outbox');
      const email = overrides.email ?? 'alice@example.fr';
      const before = outbox.filter((m) => m.to === email).length;
      if (!(await signUp(overrides)).ok) throw new Error('Sign-up failed');
      const token = verificationToken(await waitForEmail(outbox, email, before + 1));
      if (!token) throw new Error('No verification link');
      if (!(await verifyEmail(token)).ok) throw new Error('Verification failed');
      return sessionCookie(await signIn(email));
    },
  };
}

/** `name=value` of the session cookie set by a response. */
export function sessionCookie(res: Response): string {
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) throw new Error('No session cookie');
  return cookie.split(';')[0] ?? '';
}
