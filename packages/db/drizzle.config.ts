import { defineConfig } from 'drizzle-kit';

// Les scripts tournent depuis packages/db : le .env partagé est à la racine du monorepo.
try {
  process.loadEnvFile('../../.env');
} catch {
  // Pas de .env (CI, prod) : DATABASE_URL vient de l'environnement.
}

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  dbCredentials: {
    url: process.env['DATABASE_URL'] ?? '',
  },
  strict: true,
  verbose: true,
});
