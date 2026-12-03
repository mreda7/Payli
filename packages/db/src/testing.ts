/** Outils pour les tests (E2E, intégration). Jamais importé par le code applicatif. */
import { fileURLToPath } from 'node:url';

import type { Sql } from 'postgres';

export { migrateUp } from './migrations.ts';

/** Dossier des migrations du package. */
export const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

/**
 * Vide toutes les tables du schéma `public` et remet les séquences à zéro.
 * Le schéma et la table de suivi des migrations (schéma `drizzle`) sont conservés.
 */
export async function truncateAll(sql: Sql): Promise<void> {
  const tables = await sql<{ name: string }[]>`
    select quote_ident(tablename) as name from pg_tables where schemaname = 'public'`;
  if (tables.length === 0) {
    return;
  }
  const list = tables.map((table) => `public.${table.name}`).join(', ');
  await sql.unsafe(`truncate table ${list} restart identity cascade`);
}
