/**
 * Fixtures E2E. Importer `test` et `expect` depuis ce fichier, jamais depuis @playwright/test.
 * - `db` : connexion à la base E2E (une par worker).
 * - Reset automatique de la base au début de chaque fichier de test.
 * - The reset keeps the rate reference seeded by the migrations (`REFERENCE_TABLES`).
 * - `completeCompany` : remplit la fiche légale d'une entreprise, comme un onboarding terminé.
 * - `validNir`: synthetic NIR, distinct at each call, with a valid control key.
 * - `seedEmployees`: inserts fictitious employees into a company, active or archived.
 * Les fixtures métier (`authenticatedPage`…) arrivent avec leurs routes API.
 */
import { test as base } from '@playwright/test';
import postgres, { type Sql } from 'postgres';

import { E2E_DATABASE_URL } from './env';

let lastResetFile: string | undefined;

/**
 * Tables the migrations seed (the 2026 rate set, read by the SMIC rule): the reset keeps them,
 * as no test writes to them. Truncating the other tables never cascades to these.
 */
const REFERENCE_TABLES = ['rate_sets', 'rates', 'constants', 'pas_neutral_grid'];

/** Empties every customer table of `public` and resets their sequences. */
async function resetCustomerData(sql: Sql): Promise<void> {
  const tables = await sql<{ name: string }[]>`
    select quote_ident(tablename) as name from pg_tables
    where schemaname = 'public' and tablename not in ${sql(REFERENCE_TABLES)}`;
  if (tables.length === 0) {
    return;
  }
  const list = tables.map((table) => `public.${table.name}`).join(', ');
  await sql.unsafe(`truncate table ${list} restart identity cascade`);
}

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
        await resetCustomerData(db);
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

/** A fictitious employee to insert; every field but the names has a default. */
export interface SeedEmployee {
  lastName: string;
  firstName: string;
  jobTitle?: string;
  status?: 'cadre' | 'non_cadre';
  contractType?: 'CDI' | 'CDD';
  /** `YYYY-MM-DD`. */
  hireDate?: string;
  nir?: string;
  archived?: boolean;
}

/**
 * Inserts employees into the company of `email`, straight into the database, and returns them
 * with their NIR. Names and NIR are fictitious (`validNir`); the salary is a fixed 2 100 €.
 */
export async function seedEmployees(
  db: Sql,
  email: string,
  employees: readonly SeedEmployee[],
): Promise<(SeedEmployee & { nir: string })[]> {
  const seeded = employees.map((employee) => ({ ...employee, nir: employee.nir ?? validNir() }));
  for (const employee of seeded) {
    await db`insert into employees (
        company_id, last_name, first_name, nir, birth_date, address_line1, postal_code, city,
        job_title, status, contract_type, hire_date, base_salary_cents, archived_at)
      values (
        (select company_id from users where email = ${email}),
        ${employee.lastName}, ${employee.firstName}, ${employee.nir}, '1990-04-12',
        '8 rue des Lilas', '69003', 'Lyon', ${employee.jobTitle ?? 'Vendeuse'},
        ${employee.status ?? 'non_cadre'}, ${employee.contractType ?? 'CDI'},
        ${employee.hireDate ?? '2024-09-02'}, 210000,
        ${employee.archived === true ? db`now()` : null})`;
  }
  return seeded;
}
