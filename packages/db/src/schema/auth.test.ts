/**
 * The real migrations and Better Auth, configured as the API will be (M0-US2-T2), on an empty
 * Postgres (PGlite): proves the adapter works with these tables, and that the database itself
 * keeps emails unique whatever their case. As in the API, sign-up creates the company first.
 */
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { migrateUp } from '../migrations.ts';
import { migrationsFolder, truncateAll } from '../testing.ts';
import * as schema from './index.ts';

const pg = new PGlite();
const server = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0, maxConnections: 5 });
let sql: Sql;
let db: ReturnType<typeof drizzle<typeof schema>>;
let auth: ReturnType<typeof createAuth>;

function createAuth() {
  return betterAuth({
    baseURL: 'http://localhost:3001',
    secret: 'test-secret-at-least-32-characters-long',
    database: drizzleAdapter(db, { provider: 'pg', schema, usePlural: true }),
    advanced: { database: { generateId: 'uuid' } },
    emailAndPassword: { enabled: true },
    user: { additionalFields: { companyId: { type: 'string', input: false } } },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const [company] = await db
              .insert(schema.companies)
              .values({ legalName: `${user.name} SAS` })
              .returning({ id: schema.companies.id });
            return { data: { ...user, companyId: company?.id } };
          },
        },
      },
    },
    logger: { disabled: true },
  });
}

/** A company for the rows inserted without Better Auth. */
async function companyId(): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    insert into companies (legal_name) values ('Acme') returning id`;
  if (!row) throw new Error('No company inserted');
  return row.id;
}

/** Postgres error code of a rejected query: 23505 unique, 23514 check, 23503 foreign key. */
async function pgError(query: PromiseLike<unknown>): Promise<string | undefined> {
  try {
    await query;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

const password = 'correct-horse-battery-staple';

beforeAll(async () => {
  await server.start();
  sql = postgres(`postgres://postgres@${server.getServerConn()}/postgres`, {
    max: 1,
    onnotice: () => undefined,
  });
  await migrateUp(sql, migrationsFolder);
  db = drizzle(sql, { schema, casing: 'snake_case' });
  auth = createAuth();
});

afterAll(async () => {
  await sql.end();
  await server.stop();
  await pg.close();
});

beforeEach(async () => {
  await truncateAll(sql);
});

describe('Better Auth on the auth schema', () => {
  it('signs up: one user with a UUID and a lowercased email, a password account, a session', async () => {
    const result = await auth.api.signUpEmail({
      body: { name: 'Alice Martin', email: 'Alice.Martin@Example.fr', password },
    });

    expect(result.user.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(result.user.email).toBe('alice.martin@example.fr');
    const [user] = await db.select().from(schema.users).where(eq(schema.users.id, result.user.id));
    const [company] = await db.select().from(schema.companies);
    expect(user?.companyId).toBe(company?.id);
    expect(company?.legalName).toBe('Alice Martin SAS');
    const [account] = await db
      .select()
      .from(schema.accounts)
      .where(eq(schema.accounts.userId, result.user.id));
    expect(account?.providerId).toBe('credential');
    expect(account?.password).toBeTruthy();
    expect(account?.password).not.toBe(password);
    const sessions = await db
      .select()
      .from(schema.sessions)
      .where(eq(schema.sessions.userId, result.user.id));
    expect(sessions).toHaveLength(1);
  });

  it('signs in with the email in another case', async () => {
    await auth.api.signUpEmail({
      body: { name: 'Alice', email: 'alice@example.fr', password },
    });

    const result = await auth.api.signInEmail({
      body: { email: 'ALICE@Example.FR', password },
    });

    expect(result.user.email).toBe('alice@example.fr');
  });

  it('refuses a second sign-up with the same email in another case', async () => {
    await auth.api.signUpEmail({
      body: { name: 'Alice', email: 'alice@example.fr', password },
    });

    await expect(
      auth.api.signUpEmail({ body: { name: 'Other', email: 'ALICE@example.fr', password } }),
    ).rejects.toThrow();
    const users = await db.select().from(schema.users);
    expect(users).toHaveLength(1);
  });

  it('refuses a wrong password', async () => {
    await auth.api.signUpEmail({
      body: { name: 'Alice', email: 'alice@example.fr', password },
    });

    await expect(
      auth.api.signInEmail({ body: { email: 'alice@example.fr', password: 'wrong-password-1' } }),
    ).rejects.toThrow();
  });
});

describe('database constraints, without Better Auth', () => {
  it('refuses an email that is not lowercase', async () => {
    const company = await companyId();

    const code = await pgError(sql`
      insert into users (name, email, company_id) values ('A', 'Alice@x.fr', ${company})`);

    expect(code).toBe('23514');
  });

  it('refuses a duplicate email', async () => {
    const company = await companyId();
    await sql`insert into users (name, email, company_id) values ('A', 'alice@x.fr', ${company})`;

    const code = await pgError(sql`
      insert into users (name, email, company_id) values ('B', 'alice@x.fr', ${company})`);

    expect(code).toBe('23505');
  });

  it('refuses a session for an unknown user', async () => {
    const code = await pgError(sql`
      insert into sessions (token, expires_at, user_id)
      values ('t', now(), '00000000-0000-0000-0000-000000000000')`);

    expect(code).toBe('23503');
  });

  it('deletes the sessions and accounts of a deleted user', async () => {
    const { user } = await auth.api.signUpEmail({
      body: { name: 'Alice', email: 'alice@example.fr', password },
    });

    await db.delete(schema.users).where(eq(schema.users.id, user.id));

    const [counts] = await sql<{ sessions: number; accounts: number }[]>`
      select (select count(*)::int from sessions) as sessions,
             (select count(*)::int from accounts) as accounts`;
    expect(counts).toEqual({ sessions: 0, accounts: 0 });
  });
});
