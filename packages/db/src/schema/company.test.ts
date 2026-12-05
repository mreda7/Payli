/**
 * Constraints of companies, users.company_id, company_history and company_onboarding_drafts, on
 * the real migrations (PGlite). Postgres error codes: 23001 restrict, 23502 not null, 23503
 * foreign key, 23505 unique, 23514 check.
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

async function insertCompany(values: Record<string, unknown> = {}): Promise<string> {
  const row = { legal_name: 'Acme', ...values };
  const [company] = await sql<{ id: string }[]>`
    insert into companies ${sql(row)} returning id`;
  if (!company) throw new Error('No company inserted');
  return company.id;
}

async function insertUser(companyId: string, email = 'alice@acme.fr'): Promise<string> {
  const [user] = await sql<{ id: string }[]>`
    insert into users (name, email, company_id) values ('Alice', ${email}, ${companyId})
    returning id`;
  if (!user) throw new Error('No user inserted');
  return user.id;
}

const complete = {
  legal_name: 'Boulangerie Martin SARL',
  siret: '73282932000074',
  ape_code: '1071C',
  address_line1: '12 rue de la Paix',
  address_line2: null,
  postal_code: '75002',
  city: 'Paris',
  idcc: '0843',
  at_mp_rate: '2.21',
  headcount_override: 4,
  first_payroll_date: '2027-01-01',
};

describe('companies', () => {
  it('accepts an empty company, as created at sign-up', async () => {
    const id = await insertCompany({ legal_name: null });

    const [row] = await sql`
      select legal_name, siret, ape_code, idcc, at_mp_rate from companies where id = ${id}`;
    expect(row).toEqual({
      legal_name: null,
      siret: null,
      ape_code: null,
      idcc: null,
      at_mp_rate: null,
    });
  });

  it('keeps every field of a complete company, the AT/MP rate exactly', async () => {
    const id = await insertCompany(complete);

    const [row] = await sql<{ at_mp_rate: string; first_payroll_date: Date }[]>`
      select at_mp_rate, first_payroll_date::text as first_payroll_date
      from companies where id = ${id}`;
    expect(row).toEqual({ at_mp_rate: '2.2100', first_payroll_date: '2027-01-01' });
  });

  it.each([
    ['a blank legal name', { legal_name: '  ' }],
    ['a legal name of tabs and newlines', { legal_name: '\t\n\r' }],
    ['a SIRET of 13 digits', { siret: '7328293200007' }],
    ['a SIRET with a letter', { siret: '7328293200007A' }],
    ['an APE code without its letter', { ape_code: '10710' }],
    ['an APE code in lowercase', { ape_code: '1071c' }],
    ['a postal code of 4 digits', { postal_code: '7500' }],
    ['an IDCC of 3 digits', { idcc: '843' }],
    ['an AT/MP rate above 100 %', { at_mp_rate: '100.0001' }],
    ['a negative AT/MP rate', { at_mp_rate: '-0.01' }],
    ['a negative headcount', { headcount_override: -1 }],
  ])('refuses %s', async (_, values) => {
    expect(await pgError(insertCompany(values))).toBe('23514');
  });

  it('accepts the AT/MP rate bounds, 0 and 100 %', async () => {
    await insertCompany({ at_mp_rate: '0' });
    await insertCompany({ at_mp_rate: '100' });
  });

  it('refuses a SIRET already used, but allows several companies without SIRET', async () => {
    await insertCompany({ siret: '73282932000074' });
    await insertCompany();
    await insertCompany();

    expect(await pgError(insertCompany({ siret: '73282932000074' }))).toBe('23505');
  });
});

describe('users.company_id', () => {
  it('refuses a user without a company', async () => {
    const code = await pgError(sql`insert into users (name, email) values ('A', 'a@acme.fr')`);

    expect(code).toBe('23502');
  });

  it('refuses a user of an unknown company', async () => {
    const code = await pgError(insertUser('00000000-0000-0000-0000-000000000000'));

    expect(code).toBe('23503');
  });

  it('refuses to delete a company that still has users', async () => {
    const company = await insertCompany();
    await insertUser(company);

    expect(await pgError(sql`delete from companies where id = ${company}`)).toBe('23001');
  });
});

describe('company_history', () => {
  async function insertHistory(companyId: string, changedBy: string | null) {
    await sql`
      insert into company_history (company_id, changed_by, previous)
      values (${companyId}, ${changedBy}, ${JSON.stringify({ legalName: 'Acme' })}::jsonb)`;
  }

  it('keeps the change, without its author, once the author is deleted', async () => {
    const company = await insertCompany();
    const user = await insertUser(company);
    await insertHistory(company, user);

    await sql`delete from users where id = ${user}`;

    const rows = await sql`select changed_by, previous from company_history`;
    expect(rows).toEqual([{ changed_by: null, previous: { legalName: 'Acme' } }]);
  });

  it('goes with its company when the company is deleted', async () => {
    const company = await insertCompany();
    await insertHistory(company, null);

    await sql`delete from companies where id = ${company}`;

    const [row] = await sql<
      { count: number }[]
    >`select count(*)::int as count from company_history`;
    expect(row?.count).toBe(0);
  });

  it('refuses a change of an unknown company', async () => {
    const code = await pgError(insertHistory('00000000-0000-0000-0000-000000000000', null));

    expect(code).toBe('23503');
  });
});

describe('company_onboarding_drafts', () => {
  async function insertDraft(companyId: string) {
    await sql`
      insert into company_onboarding_drafts (company_id, data)
      values (${companyId}, ${JSON.stringify({ step: 'search' })}::jsonb)`;
  }

  it('keeps one draft per company', async () => {
    const company = await insertCompany();
    await insertDraft(company);

    expect(await pgError(insertDraft(company))).toBe('23505');
  });

  it('goes with its company when the company is deleted', async () => {
    const company = await insertCompany();
    await insertDraft(company);

    await sql`delete from companies where id = ${company}`;

    const [row] = await sql<
      { count: number }[]
    >`select count(*)::int as count from company_onboarding_drafts`;
    expect(row?.count).toBe(0);
  });

  it('refuses a draft of an unknown company', async () => {
    expect(await pgError(insertDraft('00000000-0000-0000-0000-000000000000'))).toBe('23503');
  });
});
