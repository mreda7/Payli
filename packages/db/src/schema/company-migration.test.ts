/**
 * Migration 0001 on a database that already has users: each of them gets a company of its
 * own before users.company_id becomes required.
 */
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { migrateUp, rollback } from '../migrations.ts';
import { migrationsFolder } from '../testing.ts';

const pg = new PGlite();
const server = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0, maxConnections: 5 });
const folder = mkdtempSync(join(tmpdir(), 'payli-migrations-'));
let sql: Sql;

/** Keeps the first `count` migrations of the journal in the copy. */
function keepMigrations(count: number) {
  const path = join(folder, 'meta/_journal.json');
  const journal = JSON.parse(
    readFileSync(join(migrationsFolder, 'meta/_journal.json'), 'utf8'),
  ) as {
    entries: unknown[];
  };
  writeFileSync(path, JSON.stringify({ ...journal, entries: journal.entries.slice(0, count) }));
}

beforeAll(async () => {
  cpSync(migrationsFolder, folder, { recursive: true });
  await server.start();
  sql = postgres(`postgres://postgres@${server.getServerConn()}/postgres`, {
    max: 1,
    onnotice: () => undefined,
  });
});

afterAll(async () => {
  await sql.end();
  await server.stop();
  await pg.close();
  rmSync(folder, { recursive: true, force: true });
});

it('gives each existing user a company of its own, named after the user, its email or a default', async () => {
  keepMigrations(1);
  await migrateUp(sql, folder);
  await sql`
    insert into users (name, email) values
      ('Alice Martin', 'alice@acme.fr'), ('Bob', 'bob@acme.fr'), (E'\t ', 'blank@acme.fr'),
      (' ', '')`;

  keepMigrations(2);
  await migrateUp(sql, folder);

  const rows = await sql<{ email: string; legal_name: string }[]>`
    select u.email, c.legal_name from users u join companies c on c.id = u.company_id
    order by u.email`;
  expect(rows).toEqual([
    { email: '', legal_name: 'Entreprise' },
    { email: 'alice@acme.fr', legal_name: 'Alice Martin' },
    { email: 'blank@acme.fr', legal_name: 'blank@acme.fr' },
    { email: 'bob@acme.fr', legal_name: 'Bob' },
  ]);
  const [column] = await sql<{ is_nullable: string }[]>`
    select is_nullable from information_schema.columns
    where table_name = 'users' and column_name = 'company_id'`;
  expect(column?.is_nullable).toBe('NO');
});

it('reverts 0003: a company still without a legal name gets the default one', async () => {
  keepMigrations(4);
  await migrateUp(sql, folder);
  const [empty] = await sql<{ id: string }[]>`
    insert into companies default values returning id`;
  const [named] = await sql<{ id: string }[]>`
    insert into companies (legal_name) values ('Acme') returning id`;

  expect(await rollback(sql, folder)).toEqual(['0003_company_legal_name_nullable']);

  const rows = await sql<{ id: string; legal_name: string }[]>`
    select id, legal_name from companies where id in (${empty?.id ?? ''}, ${named?.id ?? ''})`;
  expect(new Map(rows.map((row) => [row.id, row.legal_name]))).toEqual(
    new Map([
      [empty?.id, 'Entreprise'],
      [named?.id, 'Acme'],
    ]),
  );
  const [column] = await sql<{ is_nullable: string }[]>`
    select is_nullable from information_schema.columns
    where table_name = 'companies' and column_name = 'legal_name'`;
  expect(column?.is_nullable).toBe('NO');
});
