/**
 * Constraints of employees on the real migrations (PGlite). Postgres error codes: 22P02 invalid
 * input (enum value, fractional bigint), 23001 restrict, 23502 not null, 23503 foreign key,
 * 23505 unique, 23514 check.
 */
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { migrateUp } from '../migrations.ts';
import { migrationsFolder, truncateAll } from '../testing.ts';

const pg = new PGlite();
const server = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0, maxConnections: 5 });
let sql: Sql;

beforeAll(async () => {
  await server.start();
  sql = postgres(`postgres://postgres@${server.getServerConn()}/postgres`, {
    max: 1,
    onnotice: () => undefined,
  });
  await migrateUp(sql, migrationsFolder);
});

afterAll(async () => {
  await sql.end();
  await server.stop();
  await pg.close();
});

beforeEach(async () => {
  await truncateAll(sql);
});

async function pgError(query: PromiseLike<unknown>): Promise<string | undefined> {
  try {
    await query;
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
}

async function insertCompany(): Promise<string> {
  const [company] = await sql<{ id: string }[]>`
    insert into companies (legal_name) values ('Acme') returning id`;
  if (!company) throw new Error('No company inserted');
  return company.id;
}

function employee(companyId: string, values: Record<string, unknown> = {}) {
  return {
    company_id: companyId,
    last_name: 'Martin',
    first_name: 'Alice',
    nir: '284127510801257',
    birth_date: '1984-12-01',
    address_line1: '12 rue de la Paix',
    postal_code: '75002',
    city: 'Paris',
    job_title: 'Boulangère',
    status: 'non_cadre',
    contract_type: 'CDI',
    hire_date: '2026-01-05',
    base_salary_cents: 182_500,
    ...values,
  };
}

function insertEmployee(row: Record<string, unknown>) {
  return sql<{ id: string }[]>`insert into employees ${sql(row)} returning id`;
}

describe('employees', () => {
  it('stores an employee with the defaults: 151.67 hours, no PAS rate, not archived', async () => {
    const companyId = await insertCompany();
    await insertEmployee(employee(companyId));

    const [row] = await sql<
      {
        monthly_hours: string;
        pas_rate: string | null;
        archived_at: Date | null;
        exit_date: string | null;
        base_salary_cents: string;
      }[]
    >`select monthly_hours, pas_rate, archived_at, exit_date, base_salary_cents from employees`;
    expect(row).toEqual({
      monthly_hours: '151.67',
      pas_rate: null,
      archived_at: null,
      exit_date: null,
      base_salary_cents: '182500',
    });
  });

  it('keeps salaries above 2^31 cents exactly (bigint)', async () => {
    const companyId = await insertCompany();
    await insertEmployee(employee(companyId, { base_salary_cents: 3_000_000_000 }));

    const [row] = await sql<{ base_salary_cents: string }[]>`
      select base_salary_cents from employees`;
    expect(row?.base_salary_cents).toBe('3000000000');
  });

  it('accepts a zero salary and the largest safe integer of cents', async () => {
    const companyId = await insertCompany();
    await insertEmployee(employee(companyId, { base_salary_cents: 0 }));
    await insertEmployee(
      employee(companyId, { nir: '184022A00412345', base_salary_cents: Number.MAX_SAFE_INTEGER }),
    );

    const rows = await sql<{ base_salary_cents: string }[]>`
      select base_salary_cents from employees order by base_salary_cents`;
    expect(rows.map((row) => row.base_salary_cents)).toEqual(['0', '9007199254740991']);
  });

  it('accepts Corsican NIRs (2A, 2B) and a PAS rate with four decimals', async () => {
    const companyId = await insertCompany();
    await insertEmployee(employee(companyId, { nir: '184022A00412345', pas_rate: '7.5000' }));
    await insertEmployee(employee(companyId, { nir: '284022B00412345', pas_rate: '0' }));

    const rows = await sql`select id from employees`;
    expect(rows).toHaveLength(2);
  });

  it.each([
    ['last_name', null, '23502'],
    ['nir', null, '23502'],
    ['base_salary_cents', null, '23502'],
    ['hire_date', null, '23502'],
    ['last_name', ' \t', '23514'],
    ['first_name', '', '23514'],
    ['nir', '28412751080125', '23514'],
    ['nir', '2841275108012577', '23514'],
    ['nir', '28412_510801257', '23514'],
    ['nir', '2840222C0412345', '23514'],
    ['monthly_hours', '0', '23514'],
    ['monthly_hours', 'NaN', '23514'],
    ['base_salary_cents', -1, '23514'],
    ['base_salary_cents', '9007199254740992', '23514'],
    ['base_salary_cents', '0.5', '22P02'],
    ['base_salary_cents', '-0.5', '22P02'],
    ['pas_rate', '-0.0001', '23514'],
    ['pas_rate', '100.0001', '23514'],
    ['exit_date', '2026-01-04', '23514'],
    ['status', 'stagiaire', '22P02'],
    ['contract_type', 'interim', '22P02'],
  ])('rejects %s = %j (%s)', async (column, value, code) => {
    const companyId = await insertCompany();

    expect(await pgError(insertEmployee(employee(companyId, { [column]: value })))).toBe(code);
  });

  it('accepts an exit date equal to the hire date (one-day CDD)', async () => {
    const companyId = await insertCompany();
    await insertEmployee(
      employee(companyId, {
        contract_type: 'CDD',
        hire_date: '2026-03-02',
        exit_date: '2026-03-02',
      }),
    );

    expect(await sql`select id from employees`).toHaveLength(1);
  });

  it('requires an existing company and keeps a company with employees from being deleted', async () => {
    expect(await pgError(insertEmployee(employee('00000000-0000-0000-0000-000000000000')))).toBe(
      '23503',
    );

    const companyId = await insertCompany();
    await insertEmployee(employee(companyId));
    expect(await pgError(sql`delete from companies where id = ${companyId}`)).toBe('23001');
  });

  it('allows one active employee per NIR in a company, and rehiring once archived', async () => {
    const companyId = await insertCompany();
    const otherCompanyId = await insertCompany();
    const [first] = await insertEmployee(employee(companyId));

    expect(await pgError(insertEmployee(employee(companyId)))).toBe('23505');
    // The same person may work for another company.
    await insertEmployee(employee(otherCompanyId));

    await sql`update employees set archived_at = now() where id = ${first?.id ?? ''}`;
    await insertEmployee(employee(companyId));
    expect(await sql`select id from employees where company_id = ${companyId}`).toHaveLength(2);
  });

  it('indexes company_id', async () => {
    const rows = await sql<{ indexdef: string }[]>`
      select indexdef from pg_indexes where indexname = 'employees_company_id_idx'`;
    expect(rows[0]?.indexdef).toContain('(company_id)');
  });
});
