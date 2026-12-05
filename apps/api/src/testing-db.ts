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

import { createAuth, type Auth } from './auth.ts';
import { TEST_SECRET } from './testing.ts';

export const BASE = 'http://localhost:3001';
export const SESSION_COOKIE = '__Secure-better-auth.session_token';
export const PASSWORD = 'correct-horse-battery-staple';

export interface TestDb {
  sql: Sql;
  db: PostgresJsDatabase<typeof schema>;
  auth: Auth;
  /** Empties every table, migrations kept: call it in `beforeEach`. */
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
  return {
    sql,
    db,
    auth: createAuth({ db, secret: TEST_SECRET, baseURL: BASE }),
    reset: () => truncateAll(sql),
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

/** HTTP helpers on an app, every request sent from the API's own origin. */
export function httpClient(app: Requester) {
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    app.request(`${BASE}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE, ...headers },
      body: JSON.stringify(body),
    });
  return {
    post,
    get: (path: string, cookie?: string) =>
      app.request(`${BASE}${path}`, cookie ? { headers: { cookie } } : {}),
    signUp: (overrides: Record<string, unknown> = {}) =>
      post('/api/auth/sign-up/email', {
        name: 'Alice Martin',
        email: 'alice@example.fr',
        password: PASSWORD,
        companyName: 'Boulangerie Martin',
        ...overrides,
      }),
    signIn: (email: string, password = PASSWORD) =>
      post('/api/auth/sign-in/email', { email, password }),
  };
}

/** `name=value` of the session cookie set by a response. */
export function sessionCookie(res: Response): string {
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) throw new Error('No session cookie');
  return cookie.split(';')[0] ?? '';
}
