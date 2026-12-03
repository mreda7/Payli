import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema/index.ts';

export type Db = ReturnType<typeof createDb>['db'];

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
