import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index.ts';

export type Db = ReturnType<typeof createDb>['db'];

/*
 * DATABASE PROVIDER: the code depends on no hosting provider, only on a Postgres URL. Moving
 * from Neon to Scaleway (or any Postgres) changes DATABASE_URL, never this file:
 * - use a direct connection, not a pooler in transaction mode (Neon's "-pooler" host), which
 *   breaks the prepared statements this driver uses;
 * - verify the server certificate with `?sslmode=verify-full`: `require` encrypts without
 *   checking who answers.
 * Where the URL is set for each environment: docs/deploy.md.
 */

/**
 * Crée un client Drizzle sur Postgres. L'URL vient de `DATABASE_URL` par défaut.
 * Renvoie aussi `ping()` (vérifie la connexion, pour le healthcheck) et `close()`
 * pour libérer le pool (tests, scripts, arrêt du serveur).
 */
export function createDb(url: string | undefined = process.env['DATABASE_URL']) {
  if (!url) {
    throw new Error(
      'DATABASE_URL manquante : copiez .env.example en .env ou définissez la variable.',
    );
  }
  const sql = postgres(url, { max: 10 });
  const db = drizzle(sql, { schema, casing: 'snake_case' });
  const ping = async (): Promise<void> => {
    await sql`select 1`;
  };
  return { db, ping, close: () => sql.end() };
}
