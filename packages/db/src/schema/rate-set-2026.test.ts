/**
 * The 2026 rate reference (M3-US1-T3), delivered by a data migration: the four rate sets of
 * 2026, their constants and the employee side of their contributions. The employer rates and the
 * PAS neutral grid come with M3-US1-T4, so these tests read the tables directly: `getRateSet`
 * refuses a set without a PAS grid.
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

const PERIODS = [
  { valid_from: '2026-01-01', valid_to: '2026-04-30', smic: 1202 },
  { valid_from: '2026-05-01', valid_to: '2026-05-31', smic: 1202 },
  { valid_from: '2026-06-01', valid_to: '2026-11-30', smic: 1231 },
  { valid_from: '2026-12-01', valid_to: '2026-12-31', smic: 1251 },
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

/** [base kind, ceiling multiplier, condition, employee rate in percent]. */
const EMPLOYEE_SIDE = {
  maladie: ['brut', null, 'always', '0.0000'],
  vieillesse_plafonnee: ['T1', '1.0000', 'always', '6.9000'],
  vieillesse_deplafonnee: ['brut', null, 'always', '0.4000'],
  allocations_familiales: ['brut', null, 'always', '0.0000'],
  agirc_arrco_T1: ['T1', '1.0000', 'always', '3.1500'],
  agirc_arrco_T2: ['T2', '8.0000', 'always', '8.6400'],
  ceg_T1: ['T1', '1.0000', 'always', '0.8600'],
  ceg_T2: ['T2', '8.0000', 'always', '1.0800'],
  cet: ['total', '8.0000', 'above_pmss', '0.1400'],
  apec: ['brut', '4.0000', 'cadre', '0.0240'],
  chomage: ['brut', '4.0000', 'always', '0.0000'],
  ags: ['brut', '4.0000', 'always', '0.0000'],
  fnal: ['brut', null, 'always', '0.0000'],
  csa: ['brut', null, 'always', '0.0000'],
  formation_professionnelle: ['brut', null, 'always', '0.0000'],
  taxe_apprentissage: ['brut', null, 'always', '0.0000'],
  dialogue_social: ['brut', null, 'always', '0.0000'],
  prevoyance_cadre: ['T1', '1.0000', 'cadre', '0.0000'],
  csg_deductible: ['csg_base', null, 'always', '6.8000'],
  csg_non_deductible: ['csg_base', null, 'always', '2.4000'],
  crds: ['csg_base', null, 'always', '0.5000'],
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
        from rates r where r.rate_set_id = s.id) as rates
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
    'holds the 21 contributions with their employee rates from $valid_from',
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
        const [baseKind, ceiling, condition, employeeRate] =
          EMPLOYEE_SIDE[row.code as keyof typeof EMPLOYEE_SIDE];
        expect(row).toEqual({
          code: row.code,
          label: expect.stringMatching(/[^\s]/) as unknown,
          base_kind: baseKind,
          ceiling_multiplier: ceiling,
          condition,
          employee_rate: employeeRate,
          // Filled in by M3-US1-T4.
          employer_rate: '0.0000',
        });
      }
    },
  );

  it('is reversible: up → down → up', async () => {
    const before = await snapshot2026();
    expect(before).toHaveLength(4);

    const reverted = await rollback(sql, migrationsFolder);
    expect(reverted).toEqual([expect.stringMatching(/rate_sets_2026/) as unknown]);
    expect(await rateSets2026()).toEqual([]);
    const [orphans] = await sql<{ count: number }[]>`
      select (select count(*) from rates)::int + (select count(*) from constants)::int as count`;
    expect(orphans?.count).toBe(0);

    await migrateUp(sql, migrationsFolder);
    expect(await snapshot2026()).toEqual(before);
  });
});
