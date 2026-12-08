/**
 * The 2026 rate reference, delivered by two data migrations: the four rate sets of 2026, their
 * constants and the employee side of their contributions (M3-US1-T3), then the employer rates and
 * the mainland PAS neutral grids (M3-US1-T4). These tests read the tables directly; the API tests
 * read the same data through `getRateSet`.
 */
import { CONSTANT_UNITS, ContributionCodeSchema } from '@payli/contracts';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import postgres, { type Sql } from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { migrateUp, rollback } from '../migrations.ts';
import { migrationsFolder } from '../testing.ts';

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

/**
 * Mainland PAS neutral grids, BOFiP BOI-BAREME-000037: [lower bound in euros, rate in percent].
 * Each bracket ends where the next one starts; the last one is open.
 */
const PAS_GRID_2025 = [
  [0, '0.0000'],
  [1620, '0.5000'],
  [1683, '1.3000'],
  [1791, '2.1000'],
  [1911, '2.9000'],
  [2042, '3.5000'],
  [2151, '4.1000'],
  [2294, '5.3000'],
  [2714, '7.5000'],
  [3107, '9.9000'],
  [3539, '11.9000'],
  [3983, '13.8000'],
  [4648, '15.8000'],
  [5574, '17.9000'],
  [6974, '20.0000'],
  [8711, '24.0000'],
  [12_091, '28.0000'],
  [16_376, '33.0000'],
  [25_706, '38.0000'],
  [55_062, '43.0000'],
] as const;
const PAS_GRID_2026 = [
  [0, '0.0000'],
  [1635, '0.5000'],
  [1698, '1.3000'],
  [1807, '2.1000'],
  [1928, '2.9000'],
  [2060, '3.5000'],
  [2170, '4.1000'],
  [2315, '5.3000'],
  [2738, '7.5000'],
  [3135, '9.9000'],
  [3571, '11.9000'],
  [4019, '13.8000'],
  [4690, '15.8000'],
  [5624, '17.9000'],
  [7037, '20.0000'],
  [8789, '24.0000'],
  [12_200, '28.0000'],
  [16_523, '33.0000'],
  [25_937, '38.0000'],
  [55_558, '43.0000'],
] as const;

const PERIODS = [
  { valid_from: '2026-01-01', valid_to: '2026-04-30', smic: 1202, grid: PAS_GRID_2025 },
  { valid_from: '2026-05-01', valid_to: '2026-05-31', smic: 1202, grid: PAS_GRID_2026 },
  { valid_from: '2026-06-01', valid_to: '2026-11-30', smic: 1231, grid: PAS_GRID_2026 },
  { valid_from: '2026-12-01', valid_to: '2026-12-31', smic: 1251, grid: PAS_GRID_2026 },
];

/** Every constant but the SMIC, identical in the four sets: [unit, cents or decimal]. */
const SHARED_CONSTANTS = {
  pmss: ['cents', 400_500],
  rgdu_smic_reference: ['cents', 1202],
  rgdu_t_min: ['factor', '0.0200'],
  rgdu_t_delta_under_50: ['factor', '0.3781'],
  rgdu_t_delta_50_or_more: ['factor', '0.3821'],
  rgdu_exponent: ['factor', '1.7500'],
  rgdu_smic_ceiling_multiplier: ['factor', '3.0000'],
  csg_base_abatement: ['rate', '1.7500'],
  csg_base_abatement_pmss_ceiling: ['factor', '4.0000'],
} as const;

/** [base kind, ceiling multiplier, condition, employee rate, employer rate in percent]. */
const CONTRIBUTIONS = {
  maladie: ['brut', null, 'always', '0.0000', '13.0000'],
  vieillesse_plafonnee: ['T1', '1.0000', 'always', '6.9000', '8.5500'],
  vieillesse_deplafonnee: ['brut', null, 'always', '0.4000', '2.1100'],
  allocations_familiales: ['brut', null, 'always', '0.0000', '5.2500'],
  agirc_arrco_T1: ['T1', '1.0000', 'always', '3.1500', '4.7200'],
  agirc_arrco_T2: ['T2', '8.0000', 'always', '8.6400', '12.9500'],
  ceg_T1: ['T1', '1.0000', 'always', '0.8600', '1.2900'],
  ceg_T2: ['T2', '8.0000', 'always', '1.0800', '1.6200'],
  cet: ['total', '8.0000', 'above_pmss', '0.1400', '0.2100'],
  apec: ['brut', '4.0000', 'cadre', '0.0240', '0.0360'],
  chomage: ['brut', '4.0000', 'always', '0.0000', '4.0000'],
  ags: ['brut', '4.0000', 'always', '0.0000', '0.2500'],
  fnal: ['brut', '1.0000', 'always', '0.0000', '0.1000'],
  csa: ['brut', null, 'always', '0.0000', '0.3000'],
  formation_professionnelle: ['brut', null, 'always', '0.0000', '0.5500'],
  taxe_apprentissage: ['brut', null, 'always', '0.0000', '0.6800'],
  dialogue_social: ['brut', null, 'always', '0.0000', '0.0160'],
  prevoyance_cadre: ['T1', '1.0000', 'cadre', '0.0000', '1.5000'],
  csg_deductible: ['csg_base', null, 'always', '6.8000', '0.0000'],
  csg_non_deductible: ['csg_base', null, 'always', '2.4000', '0.0000'],
  crds: ['csg_base', null, 'always', '0.5000', '0.0000'],
} as const;

interface RateSetRow {
  id: string;
  label: string;
  valid_from: string;
  valid_to: string;
}

function rateSets2026() {
  return sql<RateSetRow[]>`
    select id, label, valid_from::text, valid_to::text from rate_sets
    where valid_from <= '2026-12-31' and valid_to >= '2026-01-01'
    order by valid_from`;
}

/** Everything the migration stores, to compare two runs of it. */
async function snapshot2026() {
  return sql`
    select s.label, s.valid_from::text, s.valid_to::text,
      (select json_agg(json_build_array(c.code, c.unit, c.value_cents, c.value_decimal::text)
        order by c.code) from constants c where c.rate_set_id = s.id) as constants,
      (select json_agg(json_build_array(r.code, r.label, r.base_kind, r.ceiling_multiplier::text,
        r.condition, r.employee_rate::text, r.employer_rate::text) order by r.code)
        from rates r where r.rate_set_id = s.id) as rates,
      (select json_agg(json_build_array(g.zone, g.lower_bound_cents::text,
        g.upper_bound_cents::text, g.rate::text) order by g.zone, g.lower_bound_cents)
        from pas_neutral_grid g where g.rate_set_id = s.id) as grid
    from rate_sets s
    where s.valid_from <= '2026-12-31' and s.valid_to >= '2026-01-01'
    order by s.valid_from`;
}

describe('2026 rate sets', () => {
  it('cover 2026 exactly, with four contiguous sets', async () => {
    const sets = await rateSets2026();
    expect(sets.map(({ valid_from, valid_to }) => ({ valid_from, valid_to }))).toEqual(
      PERIODS.map(({ valid_from, valid_to }) => ({ valid_from, valid_to })),
    );
    for (const set of sets) {
      expect(set.label).toMatch(/^2026/);
    }
  });

  it.each(PERIODS)(
    'holds every constant of the contract from $valid_from, with a SMIC of $smic cents',
    async ({ valid_from, smic }) => {
      const rows = await sql<
        { code: string; unit: string; value_cents: number | null; value_decimal: string | null }[]
      >`
        select c.code, c.unit, c.value_cents::int, c.value_decimal::text from constants c
        join rate_sets s on s.id = c.rate_set_id where s.valid_from = ${valid_from}`;

      expect(rows.map((row) => row.code).sort()).toEqual(Object.keys(CONSTANT_UNITS).sort());
      const expected = { ...SHARED_CONSTANTS, smic_hourly: ['cents', smic] } as const;
      for (const row of rows) {
        const [unit, value] = expected[row.code as keyof typeof expected];
        expect(row.unit).toBe(CONSTANT_UNITS[row.code as keyof typeof CONSTANT_UNITS]);
        expect(row).toEqual({
          code: row.code,
          unit,
          value_cents: unit === 'cents' ? value : null,
          value_decimal: unit === 'cents' ? null : value,
        });
      }
    },
  );

  it.each(PERIODS)(
    'holds the 21 contributions with their employee and employer rates from $valid_from',
    async ({ valid_from }) => {
      const rows = await sql<
        {
          code: string;
          label: string;
          base_kind: string;
          ceiling_multiplier: string | null;
          condition: string;
          employee_rate: string;
          employer_rate: string;
        }[]
      >`
        select r.code, r.label, r.base_kind, r.ceiling_multiplier::text, r.condition,
          r.employee_rate::text, r.employer_rate::text
        from rates r join rate_sets s on s.id = r.rate_set_id where s.valid_from = ${valid_from}`;

      expect(rows.map((row) => row.code).sort()).toEqual(
        [...ContributionCodeSchema.options].sort(),
      );
      for (const row of rows) {
        const [baseKind, ceiling, condition, employeeRate, employerRate] =
          CONTRIBUTIONS[row.code as keyof typeof CONTRIBUTIONS];
        expect(row).toEqual({
          code: row.code,
          label: expect.stringMatching(/[^\s]/) as unknown,
          base_kind: baseKind,
          ceiling_multiplier: ceiling,
          condition,
          employee_rate: employeeRate,
          employer_rate: employerRate,
        });
      }
    },
  );

  it.each(PERIODS)(
    'holds the mainland PAS neutral grid of its period from $valid_from',
    async ({ valid_from, grid }) => {
      const rows = await pasGrid(valid_from);
      expect(rows.every((row) => row.zone === 'mainland')).toBe(true);
      expect(rows.map(({ lower, upper, rate }) => ({ lower, upper, rate }))).toEqual(
        grid.map(([lower, rate], index) => {
          const next = grid[index + 1];
          return { lower: lower * 100, upper: next ? next[0] * 100 : null, rate };
        }),
      );
    },
  );

  // The database does not check it: each bracket must start where the previous one ends.
  it.each(PERIODS)(
    'has a continuous PAS grid from $valid_from: starts at 0, no gap, no overlap, open end',
    async ({ valid_from }) => {
      const rows = await pasGrid(valid_from);
      expect(rows.length).toBeGreaterThan(0);
      let expectedLower: number | null = 0;
      for (const row of rows) {
        expect(row.lower).toBe(expectedLower);
        expectedLower = row.upper;
      }
      expect(expectedLower).toBeNull();
    },
  );

  it('switches to the 2026 PAS grid on May 1st', async () => {
    const april = await pasGrid('2026-01-01');
    const may = await pasGrid('2026-05-01');
    expect(april[1]?.lower).toBe(162_000);
    expect(may[1]?.lower).toBe(163_500);
  });

  it('is reversible: up → down → up, employer side then rate sets', async () => {
    const before = await snapshot2026();
    expect(before).toHaveLength(4);

    // Last migration down: employer rates back to 0, no PAS grid, the employee side kept.
    const [employerSide] = await rollback(sql, migrationsFolder);
    expect(employerSide).toMatch(/^0007_/);
    expect(await rateSets2026()).toHaveLength(4);
    const [left] = await sql<{ employer: number; grid: number; employee: number }[]>`
      select (select count(*) from rates where employer_rate <> 0)::int as employer,
        (select count(*) from pas_neutral_grid)::int as grid,
        (select count(*) from rates where employee_rate <> 0)::int as employee`;
    expect(left).toEqual({ employer: 0, grid: 0, employee: 4 * 11 });

    // And the rate sets themselves.
    const reverted = await rollback(sql, migrationsFolder);
    expect(reverted).toEqual([expect.stringMatching(/rate_sets_2026$/) as unknown]);
    expect(await rateSets2026()).toEqual([]);
    const [orphans] = await sql<{ count: number }[]>`
      select (select count(*) from rates)::int + (select count(*) from constants)::int
        + (select count(*) from pas_neutral_grid)::int as count`;
    expect(orphans?.count).toBe(0);

    await migrateUp(sql, migrationsFolder);
    expect(await snapshot2026()).toEqual(before);
  });

  it('uncaps the FNAL base again when its migration goes down', async () => {
    const fnalCeilings = () => sql<{ ceiling: string | null }[]>`
      select r.ceiling_multiplier::text as ceiling from rates r
      join rate_sets s on s.id = r.rate_set_id
      where r.code = 'fnal' and s.valid_from between '2026-01-01' and '2026-12-31'`;
    expect(await fnalCeilings()).toEqual(Array.from({ length: 4 }, () => ({ ceiling: '1.0000' })));

    const [reverted] = await rollback(sql, migrationsFolder);
    expect(reverted).toMatch(/^0007_/);
    expect(await fnalCeilings()).toEqual(Array.from({ length: 4 }, () => ({ ceiling: null })));

    await migrateUp(sql, migrationsFolder);
    expect(await fnalCeilings()).toEqual(Array.from({ length: 4 }, () => ({ ceiling: '1.0000' })));
  });
});

function pasGrid(validFrom: string) {
  return sql<{ zone: string; lower: number; upper: number | null; rate: string }[]>`
    select g.zone, g.lower_bound_cents::int as lower, g.upper_bound_cents::int as upper,
      g.rate::text as rate
    from pas_neutral_grid g join rate_sets s on s.id = g.rate_set_id
    where s.valid_from = ${validFrom}
    order by g.lower_bound_cents`;
}
