/**
 * Fixtures E2E. Importer `test` et `expect` depuis ce fichier, jamais depuis @playwright/test.
 * - `db` : connexion à la base E2E (une par worker).
 * - Reset automatique de la base au début de chaque fichier de test.
 * - `completeCompany` : remplit la fiche légale d'une entreprise, comme un onboarding terminé.
 * - `validNir` : NIR synthétique, différent à chaque appel, avec une clé de contrôle valide.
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

/**
 * Fills the legal data of the company of `email`, as a finished onboarding does: the app shell
 * opens to it. The SIRET is derived from the company id, as two companies cannot share one.
 */
export async function completeCompany(db: Sql, email: string): Promise<void> {
  await db`update companies set
      legal_name = 'Boulangerie Martin SARL',
      siret = lpad(abs(hashtext(id::text))::text, 14, '0'), ape_code = '1071C',
      address_line1 = '12 rue de la République', postal_code = '69002', city = 'Lyon',
      at_mp_rate = 1.3, first_payroll_date = '2027-01-01'
    where id = (select company_id from users where email = ${email})`;
}

let nirSequence = 0;

/**
 * A synthetic NIR, distinct at each call: a man born in April 1990 in Paris (75 056), with a
 * running order number and the control key 97 − (n mod 97). No real person is targeted.
 */
export function validNir(): string {
  nirSequence += 1;
  const body = `1900475056${String(nirSequence).padStart(3, '0')}`;
  const key = 97 - (Number(body) % 97);
  return `${body}${String(key).padStart(2, '0')}`;
}
