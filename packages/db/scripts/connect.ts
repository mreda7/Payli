import { fileURLToPath } from 'node:url';

import postgres from 'postgres';

// Lancé depuis packages/db : le .env partagé est à la racine du monorepo.
try {
  process.loadEnvFile('../../.env');
} catch {
  // Pas de .env (CI, prod) : DATABASE_URL vient de l'environnement.
}

export const migrationsFolder = fileURLToPath(new URL('../migrations', import.meta.url));

export function connect() {
  const url = process.env['DATABASE_URL'];
  if (!url) {
    throw new Error(
      'DATABASE_URL manquante : copiez .env.example en .env ou définissez la variable.',
    );
  }
  return postgres(url, { max: 1, onnotice: () => undefined });
}
