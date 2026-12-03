import { migrateUp, migrationsFolder } from '@payli/db/testing';
import postgres from 'postgres';

import { E2E_DATABASE_URL } from './env';

/** Crée la base E2E si besoin et applique toutes les migrations. */
export default async function globalSetup() {
  const url = new URL(E2E_DATABASE_URL);
  const database = url.pathname.slice(1);
  if (!/^\w+$/.test(database)) {
    throw new Error(`Nom de base E2E invalide : « ${database} »`);
  }

  const admin = postgres({ ...connectionOf(url), database: 'postgres', onnotice: () => undefined });
  try {
    const [exists] = await admin`select 1 from pg_database where datname = ${database}`;
    if (!exists) {
      await admin.unsafe(`create database ${database}`);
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

function connectionOf(url: URL) {
  return {
    host: url.hostname,
    port: Number(url.port || 5432),
    username: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
  };
}
