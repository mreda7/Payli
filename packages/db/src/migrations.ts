/**
 * Migrations réversibles. Drizzle ne génère que les « up » (`NNNN_x.sql`) : chaque
 * migration doit être accompagnée d'un `NNNN_x.down.sql` écrit à la main.
 * Voir packages/db/README.md.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import type { Sql } from 'postgres';

/** Table de suivi de Drizzle : une ligne par migration, `created_at` = `when` du journal. */
const MIGRATIONS_TABLE = 'drizzle.__drizzle_migrations';

export interface MigrationEntry {
  idx: number;
  tag: string;
  when: number;
  downPath: string;
}

export function readJournal(folder: string): MigrationEntry[] {
  const journal = JSON.parse(readFileSync(join(folder, 'meta/_journal.json'), 'utf8')) as {
    entries: { idx: number; tag: string; when: number }[];
  };
  return journal.entries.map(({ idx, tag, when }) => ({
    idx,
    tag,
    when,
    downPath: join(folder, `${tag}.down.sql`),
  }));
}

/** Fichiers down manquants, par exemple `["0003_x.down.sql"]`. */
export function missingDownFiles(folder: string): string[] {
  return readJournal(folder)
    .filter((entry) => !existsSync(entry.downPath))
    .map((entry) => `${entry.tag}.down.sql`);
}

/** `when` des migrations appliquées, de la plus récente à la plus ancienne. */
async function appliedMigrations(sql: Sql): Promise<number[]> {
  const [table] = await sql<{ exists: boolean }[]>`
    select to_regclass(${MIGRATIONS_TABLE}) is not null as exists`;
  if (!table?.exists) {
    return [];
  }
  const rows = await sql<{ created_at: string }[]>`
    select created_at from drizzle.__drizzle_migrations order by created_at desc`;
  return rows.map((row) => Number(row.created_at));
}

/**
 * Annule des migrations, de la plus récente à la plus ancienne, dans une seule transaction.
 * Sans `to` : annule la dernière migration appliquée. Avec `to` : garde les `to` premières
 * migrations du journal (`to: 0` annule tout). Renvoie les tags annulés.
 */
export async function rollback(
  sql: Sql,
  folder: string,
  { to }: { to?: number } = {},
): Promise<string[]> {
  const entries = readJournal(folder);
  const applied = await appliedMigrations(sql);
  const targets = applied.map((when) => {
    const entry = entries.find((candidate) => candidate.when === when);
    if (!entry) {
      throw new Error(`Migration appliquée absente du journal (created_at = ${String(when)})`);
    }
    return entry;
  });
  const toRevert = to === undefined ? targets.slice(0, 1) : targets.filter((e) => e.idx >= to);

  const missing = toRevert.filter((entry) => !existsSync(entry.downPath));
  if (missing.length > 0) {
    throw new Error(
      `Fichiers down manquants : ${missing.map((e) => `${e.tag}.down.sql`).join(', ')}`,
    );
  }

  await sql.begin(async (tx) => {
    for (const entry of toRevert) {
      await tx.unsafe(readFileSync(entry.downPath, 'utf8'));
      await tx.unsafe(`delete from ${MIGRATIONS_TABLE} where created_at = $1`, [entry.when]);
    }
  });
  return toRevert.map((entry) => entry.tag);
}

export async function migrateUp(sql: Sql, folder: string): Promise<void> {
  await migrate(drizzle(sql), { migrationsFolder: folder });
}

const EXCLUDED_SCHEMAS = `('pg_catalog', 'information_schema', 'pg_toast', 'drizzle')`;

/** Empreinte textuelle et triée du schéma (hors tables de suivi de Drizzle). */
export async function schemaSnapshot(sql: Sql): Promise<string[]> {
  const rows = await sql.unsafe<{ line: string }[]>(`
    select 'schema ' || nspname as line from pg_namespace
      where nspname not in ${EXCLUDED_SCHEMAS} and nspname not like 'pg_%'
    union all
    select 'column ' || table_schema || '.' || table_name || '.' || column_name || ' ' || data_type
      || ' ' || is_nullable || ' ' || coalesce(column_default, '')
      from information_schema.columns where table_schema not in ${EXCLUDED_SCHEMAS}
    union all
    select 'index ' || indexdef from pg_indexes where schemaname not in ${EXCLUDED_SCHEMAS}
    union all
    select 'constraint ' || n.nspname || '.' || c.conname || ' ' || pg_get_constraintdef(c.oid)
      from pg_constraint c join pg_namespace n on n.oid = c.connamespace
      where n.nspname not in ${EXCLUDED_SCHEMAS}
    union all
    select 'enum ' || n.nspname || '.' || t.typname || ' '
      || string_agg(e.enumlabel, ',' order by e.enumsortorder)
      from pg_type t join pg_enum e on e.enumtypid = t.oid
      join pg_namespace n on n.oid = t.typnamespace
      where n.nspname not in ${EXCLUDED_SCHEMAS} group by n.nspname, t.typname
    union all
    select 'sequence ' || sequence_schema || '.' || sequence_name
      from information_schema.sequences where sequence_schema not in ${EXCLUDED_SCHEMAS}
    union all
    select 'view ' || table_schema || '.' || table_name
      from information_schema.views where table_schema not in ${EXCLUDED_SCHEMAS}
    order by 1`);
  return rows.map((row) => row.line);
}

function diff(expected: string[], actual: string[]): string {
  const removed = expected.filter((line) => !actual.includes(line)).map((line) => `- ${line}`);
  const added = actual.filter((line) => !expected.includes(line)).map((line) => `+ ${line}`);
  return [...removed, ...added].join('\n');
}

/**
 * Sur une base vide : toutes les up → toutes les down → toutes les up.
 * Échoue si une migration n'a pas de down, si les down ne ramènent pas au schéma
 * initial, ou si le schéma final diffère du premier passage. Renvoie le nombre de migrations.
 */
export async function checkReversible(sql: Sql, folder: string): Promise<number> {
  const missing = missingDownFiles(folder);
  if (missing.length > 0) {
    throw new Error(`Fichiers down manquants : ${missing.join(', ')}`);
  }
  if ((await appliedMigrations(sql)).length > 0) {
    throw new Error('La vérification exige une base vide (des migrations sont déjà appliquées)');
  }

  const empty = await schemaSnapshot(sql);
  await migrateUp(sql, folder);
  const migrated = await schemaSnapshot(sql);

  await rollback(sql, folder, { to: 0 });
  const reverted = await schemaSnapshot(sql);
  if (diff(empty, reverted)) {
    throw new Error(`Les down ne ramènent pas au schéma initial :\n${diff(empty, reverted)}`);
  }

  await migrateUp(sql, folder);
  const remigrated = await schemaSnapshot(sql);
  if (diff(migrated, remigrated)) {
    throw new Error(`Le schéma diffère après up → down → up :\n${diff(migrated, remigrated)}`);
  }
  return readJournal(folder).length;
}
