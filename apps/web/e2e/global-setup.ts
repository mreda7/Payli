import { migrateUp, migrationsFolder } from '@payli/db/testing';
import postgres from 'postgres';

import { E2E_DATABASE_NAME, E2E_DATABASE_URL } from './env';

/** Crée la base E2E si besoin et applique toutes les migrations. */
export default async function globalSetup() {
  // URL complète (TLS, options…) : seule la base change, pour se connecter à `postgres`.
  // env.ts garantit l'absence de paramètre `database` qui primerait sur le chemin.
  const adminUrl = new URL(E2E_DATABASE_URL);
  adminUrl.pathname = '/postgres';
  const admin = postgres(adminUrl.toString(), { onnotice: () => undefined });
  try {
    const [exists] = await admin`select 1 from pg_database where datname = ${E2E_DATABASE_NAME}`;
    if (!exists) {
      // Nom validé par env.ts (/^\w+_e2e$/) : sûr à interpoler.
      await admin.unsafe(`create database ${E2E_DATABASE_NAME}`);
    }
  } finally {
    await admin.end();
  }

  const sql = postgres(E2E_DATABASE_URL, { max: 1, onnotice: () => undefined });
  try {
    await migrateUp(sql, migrationsFolder);
  } finally {
    await sql.end();
  }
}
