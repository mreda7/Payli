import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import postgres, { type Sql } from 'postgres';
import { afterEach, describe, expect, it } from 'vitest';

import { checkReversible, migrateUp, missingDownFiles, rollback } from './migrations.ts';

const fixtures = fileURLToPath(new URL('./__fixtures__/migrations', import.meta.url));
const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) {
    await cleanup();
  }
});

/** Base Postgres vide (PGlite), accédée via le vrai driver postgres-js. */
async function emptyDatabase(): Promise<Sql> {
  const pg = new PGlite();
  const server = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0, maxConnections: 5 });
  await server.start();
  const sql = postgres(`postgres://postgres@${server.getServerConn()}/postgres`, {
    max: 1,
    onnotice: () => undefined,
  });
  cleanups.push(async () => {
    await sql.end();
    await server.stop();
    await pg.close();
  });
  return sql;
}

/** Copie modifiable des migrations de test. */
function fixtureCopy(): string {
  const folder = mkdtempSync(join(tmpdir(), 'payli-migrations-'));
  cpSync(fixtures, folder, { recursive: true });
  cleanups.push(() => {
    rmSync(folder, { recursive: true, force: true });
    return Promise.resolve();
  });
  return folder;
}

async function tables(sql: Sql): Promise<string[]> {
  const rows = await sql<{ name: string }[]>`
    select table_name as name from information_schema.tables
    where table_schema = 'public' order by 1`;
  return rows.map((row) => row.name);
}

async function appliedCount(sql: Sql): Promise<number> {
  const [row] = await sql<{ n: number }[]>`
    select count(*)::int as n from drizzle.__drizzle_migrations`;
  return row?.n ?? -1;
}

describe('rollback', () => {
  it('annule par défaut la dernière migration, que migrate ré-applique ensuite', async () => {
    const sql = await emptyDatabase();
    await migrateUp(sql, fixtures);
    expect(await tables(sql)).toEqual(['company', 'employee']);

    expect(await rollback(sql, fixtures)).toEqual(['0001_employee']);
    expect(await tables(sql)).toEqual(['company']);
    expect(await appliedCount(sql)).toBe(1);

    await migrateUp(sql, fixtures);
    expect(await tables(sql)).toEqual(['company', 'employee']);
  });

  it('--to 0 annule tout, dans l’ordre inverse', async () => {
    const sql = await emptyDatabase();
    await migrateUp(sql, fixtures);
    expect(await rollback(sql, fixtures, { to: 0 })).toEqual(['0001_employee', '0000_company']);
    expect(await tables(sql)).toEqual([]);
    expect(await appliedCount(sql)).toBe(0);
  });

  it('--to 1 garde la première migration', async () => {
    const sql = await emptyDatabase();
    await migrateUp(sql, fixtures);
    expect(await rollback(sql, fixtures, { to: 1 })).toEqual(['0001_employee']);
    expect(await tables(sql)).toEqual(['company']);
  });

  it('ne fait rien sur une base sans migration', async () => {
    const sql = await emptyDatabase();
    expect(await rollback(sql, fixtures)).toEqual([]);
  });

  it('refuse d’annuler une migration sans down, sans rien modifier', async () => {
    const sql = await emptyDatabase();
    const folder = fixtureCopy();
    await migrateUp(sql, folder);
    rmSync(join(folder, '0001_employee.down.sql'));
    await expect(rollback(sql, folder)).rejects.toThrow(/0001_employee\.down\.sql/);
    expect(await tables(sql)).toEqual(['company', 'employee']);
  });

  it('annule tout ou rien si un down échoue', async () => {
    const sql = await emptyDatabase();
    const folder = fixtureCopy();
    await migrateUp(sql, folder);
    writeFileSync(join(folder, '0000_company.down.sql'), 'DROP TABLE "inexistante";');
    await expect(rollback(sql, folder, { to: 0 })).rejects.toThrow();
    expect(await tables(sql)).toEqual(['company', 'employee']);
    expect(await appliedCount(sql)).toBe(2);
  });
});

describe('checkReversible', () => {
  it('valide up → down → up sur des migrations réversibles', async () => {
    const sql = await emptyDatabase();
    expect(await checkReversible(sql, fixtures)).toBe(2);
    expect(await tables(sql)).toEqual(['company', 'employee']);
  });

  it('échoue si une migration n’a pas de down', async () => {
    const folder = fixtureCopy();
    rmSync(join(folder, '0000_company.down.sql'));
    expect(missingDownFiles(folder)).toEqual(['0000_company.down.sql']);
    await expect(checkReversible(await emptyDatabase(), folder)).rejects.toThrow(
      /0000_company\.down\.sql/,
    );
  });

  it('échoue si un down oublie un objet (schéma non restauré)', async () => {
    const folder = fixtureCopy();
    writeFileSync(join(folder, '0001_employee.down.sql'), 'DROP TABLE "employee";');
    await expect(checkReversible(await emptyDatabase(), folder)).rejects.toThrow(
      /schéma initial[\s\S]*\+ enum public\.contract cdi,cdd/,
    );
  });

  it('exige une base vide', async () => {
    const sql = await emptyDatabase();
    await migrateUp(sql, fixtures);
    await expect(checkReversible(sql, fixtures)).rejects.toThrow(/base vide/);
  });
});
