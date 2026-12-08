/**
 * The versioned rate reference (M3-US1-T1) on the real migrations (PGlite): rate sets, their
 * contribution rates, constants and PAS neutral grid. Postgres error codes: 22P02 invalid input
 * (enum value), 23502 not null, 23503 foreign key, 23505 unique, 23514 check, 23P01 exclusion.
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

function insertRateSet(values: Record<string, unknown> = {}) {
  return sql<{ id: string }[]>`insert into rate_sets ${sql({
    label: '2026 — janvier à avril',
    valid_from: '2026-01-01',
    valid_to: '2026-04-30',
    ...values,
  })} returning id`;
}

async function rateSetId(values: Record<string, unknown> = {}): Promise<string> {
  const [row] = await insertRateSet(values);
  if (!row) throw new Error('No rate set inserted');
  return row.id;
}

function insertRate(rateSet: string, values: Record<string, unknown> = {}) {
  return sql`insert into rates ${sql({
    rate_set_id: rateSet,
    code: 'vieillesse_plafonnee',
    label: 'Sécurité sociale plafonnée',
    base_kind: 'T1',
    employee_rate: '6.9000',
    employer_rate: '8.5500',
    ...values,
  })}`;
}

function insertConstant(rateSet: string, values: Record<string, unknown> = {}) {
  return sql`insert into constants ${sql({
    rate_set_id: rateSet,
    code: 'smic_hourly',
    unit: 'cents',
    value_cents: 1202,
    ...values,
  })}`;
}

function insertBracket(rateSet: string, values: Record<string, unknown> = {}) {
  return sql`insert into pas_neutral_grid ${sql({
    rate_set_id: rateSet,
    zone: 'mainland',
    lower_bound_cents: 0,
    upper_bound_cents: 162_000,
    rate: '0.0000',
    ...values,
  })}`;
}

describe('rate_sets', () => {
  it('stores a rate set with its end date', async () => {
    await insertRateSet({
      label: '2026 — à partir de juin',
      valid_from: '2026-06-01',
      valid_to: '2026-12-31',
    });

    const [row] = await sql<{ label: string; valid_from: string; valid_to: string }[]>`
      select label, valid_from::text, valid_to::text from rate_sets`;
    expect(row).toEqual({
      label: '2026 — à partir de juin',
      valid_from: '2026-06-01',
      valid_to: '2026-12-31',
    });
  });

  it('refuses a rate set without an end date', async () => {
    expect(await pgError(insertRateSet({ valid_to: null }))).toBe('23502');
  });

  it('accepts a one-day rate set', async () => {
    expect(await pgError(insertRateSet({ valid_from: '2026-05-01', valid_to: '2026-05-01' }))).toBe(
      undefined,
    );
  });

  it('refuses an end date before the start date', async () => {
    expect(await pgError(insertRateSet({ valid_from: '2026-05-01', valid_to: '2026-04-30' }))).toBe(
      '23514',
    );
  });

  it('refuses a blank label', async () => {
    expect(await pgError(insertRateSet({ label: '  ' }))).toBe('23514');
  });

  it('refuses a rate set without a start date', async () => {
    expect(await pgError(insertRateSet({ valid_from: null }))).toBe('23502');
  });

  it('accepts consecutive rate sets: the next one starts the day after the previous one ends', async () => {
    await insertRateSet({ valid_from: '2026-01-01', valid_to: '2026-04-30' });
    await insertRateSet({ valid_from: '2026-05-01', valid_to: '2026-05-31' });
    await insertRateSet({ valid_from: '2026-06-01', valid_to: '2026-12-31' });

    const [row] = await sql<{ n: number }[]>`select count(*)::int as n from rate_sets`;
    expect(row?.n).toBe(3);
  });

  it('refuses two rate sets sharing a day, the end date included', async () => {
    await insertRateSet({ valid_from: '2026-01-01', valid_to: '2026-04-30' });

    expect(await pgError(insertRateSet({ valid_from: '2026-04-30', valid_to: '2026-05-31' }))).toBe(
      '23P01',
    );
  });

  it('refuses a rate set inside another one', async () => {
    await insertRateSet({ valid_from: '2026-06-01', valid_to: '2026-12-31' });

    expect(await pgError(insertRateSet({ valid_from: '2026-07-01', valid_to: '2026-07-31' }))).toBe(
      '23P01',
    );
  });

  it('refuses a rate set covering another one', async () => {
    await insertRateSet({ valid_from: '2027-01-01', valid_to: '2027-12-31' });

    expect(await pgError(insertRateSet({ valid_from: '2026-01-01', valid_to: '2028-12-31' }))).toBe(
      '23P01',
    );
  });

  it('deletes the rates, constants and grid of a deleted rate set', async () => {
    const rateSet = await rateSetId();
    await insertRate(rateSet);
    await insertConstant(rateSet);
    await insertBracket(rateSet);

    await sql`delete from rate_sets where id = ${rateSet}`;

    const [counts] = await sql<{ rates: number; constants: number; brackets: number }[]>`
      select (select count(*)::int from rates) as rates,
             (select count(*)::int from constants) as constants,
             (select count(*)::int from pas_neutral_grid) as brackets`;
    expect(counts).toEqual({ rates: 0, constants: 0, brackets: 0 });
  });
});

describe('rates', () => {
  it('stores a rate with the defaults: no ceiling multiplier, condition always', async () => {
    const rateSet = await rateSetId();
    await insertRate(rateSet);

    const [row] = await sql<
      {
        code: string;
        base_kind: string;
        employee_rate: string;
        employer_rate: string;
        ceiling_multiplier: string | null;
        condition: string;
      }[]
    >`select code, base_kind, employee_rate, employer_rate, ceiling_multiplier, condition
      from rates`;
    expect(row).toEqual({
      code: 'vieillesse_plafonnee',
      base_kind: 'T1',
      employee_rate: '6.9000',
      employer_rate: '8.5500',
      ceiling_multiplier: null,
      condition: 'always',
    });
  });

  it('defaults a missing employee or employer rate to zero', async () => {
    const rateSet = await rateSetId();
    await sql`insert into rates (rate_set_id, code, label, base_kind)
      values (${rateSet}, 'maladie', 'Maladie', 'brut')`;

    const [row] = await sql<{ employee_rate: string; employer_rate: string }[]>`
      select employee_rate, employer_rate from rates`;
    expect(row).toEqual({ employee_rate: '0.0000', employer_rate: '0.0000' });
  });

  it('accepts every base kind', async () => {
    const rateSet = await rateSetId();
    for (const baseKind of ['brut', 'T1', 'T2', 'csg_base', 'total']) {
      await insertRate(rateSet, { code: `code_${baseKind}`, base_kind: baseKind });
    }

    const rows = await sql<{ base_kind: string }[]>`select base_kind from rates order by code`;
    expect(rows).toHaveLength(5);
  });

  it('refuses an unknown base kind', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertRate(rateSet, { base_kind: 'net' }))).toBe('22P02');
  });

  it('stores a ceiling multiplier and a condition', async () => {
    const rateSet = await rateSetId();
    await insertRate(rateSet, {
      code: 'apec',
      base_kind: 'brut',
      employee_rate: '0.0240',
      employer_rate: '0.0360',
      ceiling_multiplier: '4',
      condition: 'cadre',
    });

    const [row] = await sql<{ ceiling_multiplier: string; condition: string }[]>`
      select ceiling_multiplier, condition from rates`;
    expect(row).toEqual({ ceiling_multiplier: '4.0000', condition: 'cadre' });
  });

  it('accepts every condition', async () => {
    const rateSet = await rateSetId();
    for (const condition of ['always', 'cadre', 'non_cadre', 'above_pmss']) {
      await insertRate(rateSet, { code: `code_${condition}`, condition });
    }

    const rows = await sql<{ condition: string }[]>`select condition from rates`;
    expect(rows).toHaveLength(4);
  });

  it('refuses a null condition', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertRate(rateSet, { condition: null }))).toBe('23502');
  });

  it('refuses an unknown condition', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertRate(rateSet, { condition: 'apprenti' }))).toBe('22P02');
  });

  it('refuses the same code twice in a rate set, but not in two rate sets', async () => {
    const first = await rateSetId();
    const second = await rateSetId({ valid_from: '2026-05-01', valid_to: '2026-12-31' });
    await insertRate(first);

    expect(await pgError(insertRate(second))).toBe(undefined);
    expect(await pgError(insertRate(first))).toBe('23505');
  });

  it('refuses a blank code or label', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertRate(rateSet, { code: '' }))).toBe('23514');
    expect(await pgError(insertRate(rateSet, { label: ' ' }))).toBe('23514');
  });

  it('refuses a code that is not snake_case', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertRate(rateSet, { code: 'Vieillesse plafonnée' }))).toBe('23514');
  });

  it.each([
    ['employee_rate', '-0.0001'],
    ['employee_rate', '100.0001'],
    ['employee_rate', 'NaN'],
    ['employer_rate', '-0.0001'],
    ['employer_rate', '100.0001'],
    ['employer_rate', 'NaN'],
  ])('refuses %s = %s', async (column, value) => {
    const rateSet = await rateSetId();
    expect(await pgError(insertRate(rateSet, { [column]: value }))).toBe('23514');
  });

  it('accepts the rate bounds 0 and 100', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertRate(rateSet, { employee_rate: '0', employer_rate: '100' }))).toBe(
      undefined,
    );
  });

  it.each(['0', '-1', 'NaN'])('refuses a ceiling multiplier of %s', async (value) => {
    const rateSet = await rateSetId();
    expect(await pgError(insertRate(rateSet, { ceiling_multiplier: value }))).toBe('23514');
  });

  it('refuses a rate of an unknown rate set', async () => {
    expect(await pgError(insertRate('00000000-0000-0000-0000-000000000000'))).toBe('23503');
  });
});

describe('constants', () => {
  it('stores a constant in each unit', async () => {
    const rateSet = await rateSetId();
    await insertConstant(rateSet, { code: 'smic_hourly', unit: 'cents', value_cents: 1202 });
    await insertConstant(rateSet, { code: 'pmss', unit: 'cents', value_cents: 400_500 });
    const decimal = { value_cents: null };
    await insertConstant(rateSet, {
      ...decimal,
      code: 'rgdu_exit_smic',
      unit: 'factor',
      value_decimal: '3',
    });
    await insertConstant(rateSet, {
      ...decimal,
      code: 'rgdu_tmin',
      unit: 'factor',
      value_decimal: '0.0200',
    });
    await insertConstant(rateSet, {
      ...decimal,
      code: 'fnal_rate',
      unit: 'rate',
      value_decimal: '0.1000',
    });

    const rows = await sql<
      { code: string; unit: string; value_cents: string | null; value_decimal: string | null }[]
    >`select code, unit, value_cents, value_decimal from constants order by code`;
    expect(rows).toEqual([
      { code: 'fnal_rate', unit: 'rate', value_cents: null, value_decimal: '0.1000' },
      { code: 'pmss', unit: 'cents', value_cents: '400500', value_decimal: null },
      { code: 'rgdu_exit_smic', unit: 'factor', value_cents: null, value_decimal: '3.0000' },
      { code: 'rgdu_tmin', unit: 'factor', value_cents: null, value_decimal: '0.0200' },
      { code: 'smic_hourly', unit: 'cents', value_cents: '1202', value_decimal: null },
    ]);
  });

  it('refuses an unknown unit', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertConstant(rateSet, { unit: 'euros' }))).toBe('22P02');
  });

  it('refuses a fraction of a cent', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertConstant(rateSet, { unit: 'cents', value_cents: '1202.5' }))).toBe(
      '22P02',
    );
  });

  it('refuses a rate constant above 100', async () => {
    const rateSet = await rateSetId();
    expect(
      await pgError(
        insertConstant(rateSet, { unit: 'rate', value_cents: null, value_decimal: '100.0001' }),
      ),
    ).toBe('23514');
  });

  it.each(['-1', 'NaN'])('refuses a value of %s', async (value) => {
    const rateSet = await rateSetId();
    expect(
      await pgError(
        insertConstant(rateSet, { unit: 'factor', value_cents: null, value_decimal: value }),
      ),
    ).toBe('23514');
  });

  it('refuses a cents constant above Number.MAX_SAFE_INTEGER', async () => {
    const rateSet = await rateSetId();
    expect(
      await pgError(insertConstant(rateSet, { unit: 'cents', value_cents: '9007199254740992' })),
    ).toBe('23514');
  });

  it('refuses the same code twice in a rate set, but not in two rate sets', async () => {
    const first = await rateSetId();
    const second = await rateSetId({ valid_from: '2026-05-01', valid_to: '2026-12-31' });
    await insertConstant(first);

    expect(await pgError(insertConstant(second))).toBe(undefined);
    expect(await pgError(insertConstant(first))).toBe('23505');
  });

  it('refuses a code that is not snake_case', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertConstant(rateSet, { code: 'SMIC horaire' }))).toBe('23514');
  });

  it('refuses a negative amount', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertConstant(rateSet, { value_cents: -1 }))).toBe('23514');
  });

  it.each([
    ['both values', { unit: 'cents', value_cents: 1202, value_decimal: '12.02' }],
    ['no value', { unit: 'cents', value_cents: null }],
    ['an amount stored as a decimal', { unit: 'cents', value_cents: null, value_decimal: '1202' }],
    ['a rate stored in cents', { unit: 'rate', value_cents: 10 }],
    ['a factor stored in cents', { unit: 'factor', value_cents: 3 }],
  ])('refuses %s', async (_case, values) => {
    const rateSet = await rateSetId();
    expect(await pgError(insertConstant(rateSet, values))).toBe('23514');
  });
});

describe('pas_neutral_grid', () => {
  it('stores the brackets of each zone, the last one open-ended', async () => {
    const rateSet = await rateSetId();
    await insertBracket(rateSet, {
      zone: 'mainland',
      lower_bound_cents: 0,
      upper_bound_cents: 162_000,
    });
    await insertBracket(rateSet, {
      zone: 'mainland',
      lower_bound_cents: 162_000,
      upper_bound_cents: null,
      rate: '43.0000',
    });
    await insertBracket(rateSet, { zone: 'guadeloupe_martinique_reunion' });
    await insertBracket(rateSet, { zone: 'guyane_mayotte' });

    const rows = await sql<{ zone: string; upper_bound_cents: string | null; rate: string }[]>`
      select zone, upper_bound_cents, rate from pas_neutral_grid
      order by zone, lower_bound_cents`;
    expect(rows).toEqual([
      { zone: 'guadeloupe_martinique_reunion', upper_bound_cents: '162000', rate: '0.0000' },
      { zone: 'guyane_mayotte', upper_bound_cents: '162000', rate: '0.0000' },
      { zone: 'mainland', upper_bound_cents: '162000', rate: '0.0000' },
      { zone: 'mainland', upper_bound_cents: null, rate: '43.0000' },
    ]);
  });

  it('refuses an unknown zone', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertBracket(rateSet, { zone: 'corse' }))).toBe('22P02');
  });

  it('refuses an upper bound that is not above the lower bound', async () => {
    const rateSet = await rateSetId();
    expect(
      await pgError(
        insertBracket(rateSet, { lower_bound_cents: 162_000, upper_bound_cents: 162_000 }),
      ),
    ).toBe('23514');
  });

  it('refuses a negative lower bound', async () => {
    const rateSet = await rateSetId();
    expect(await pgError(insertBracket(rateSet, { lower_bound_cents: -1 }))).toBe('23514');
  });

  it.each(['-0.0001', '100.0001', 'NaN'])('refuses a rate of %s', async (value) => {
    const rateSet = await rateSetId();
    expect(await pgError(insertBracket(rateSet, { rate: value }))).toBe('23514');
  });

  it('refuses two brackets with the same lower bound in a zone, but not in two zones', async () => {
    const rateSet = await rateSetId();
    await insertBracket(rateSet);

    expect(await pgError(insertBracket(rateSet, { zone: 'guyane_mayotte' }))).toBe(undefined);
    expect(await pgError(insertBracket(rateSet, { upper_bound_cents: 170_000 }))).toBe('23505');
  });
});
