/**
 * Fixtures E2E. Importer `test` et `expect` depuis ce fichier, jamais depuis @playwright/test.
 * - `db` : connexion à la base E2E (une par worker).
 * - Reset automatique de la base au début de chaque fichier de test.
 * Les fixtures métier (`authenticatedPage`, `seedEmployees`…) arrivent avec leurs routes API.
 */
import { test as base } from '@playwright/test';
import { truncateAll } from '@payli/db/testing';
import postgres, { type Sql } from 'postgres';

import { E2E_DATABASE_URL } from './env';

let lastResetFile: string | undefined;

export const test = base.extend<{ resetPerFile: undefined }, { db: Sql }>({
  db: [
    // Playwright lit les paramètres de la fixture : `{}` (aucune dépendance) est requis.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const sql = postgres(E2E_DATABASE_URL, { max: 2, onnotice: () => undefined });
      await use(sql);
      await sql.end();
    },
    { scope: 'worker' },
  ],
  resetPerFile: [
    async ({ db }, use, testInfo) => {
      if (testInfo.file !== lastResetFile) {
        await truncateAll(db);
        lastResetFile = testInfo.file;
      }
      await use(undefined);
    },
    { auto: true },
  ],
});

export { expect } from '@playwright/test';
