/**
 * `getRateSet(date)` on the real migrations (PGlite): the one rate set in effect at a date, its
 * bounds included, mapped to the `RateSet` contract the payroll engine consumes.
 */
import {
  CONSTANT_UNITS,
  ContributionCodeSchema,
  PasZoneSchema,
  RateBaseKindSchema,
  RateConditionSchema,
  rateFromPercent,
} from '@payli/contracts';
import { schema } from '@payli/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AmbiguousRateSetError,
  RateSetNotFoundError,
  createRateSetRepository,
  type RateSetRepository,
} from './rate-set-repository.ts';
import { startTestDb, type TestDb } from './testing-db.ts';

let testDb: TestDb;
let repository: RateSetRepository;

beforeAll(async () => {
  testDb = await startTestDb();
  repository = createRateSetRepository(testDb.db);
});

afterAll(async () => {
  await testDb.stop();
});

beforeEach(async () => {
  await testDb.reset();
});

/** Every constant of the contract, at its unit; `overrides` replaces a row by code. */
const CONSTANT_ROWS: Record<
  string,
  { unit: string; value_cents?: number; value_decimal?: string }
> = {
  smic_hourly: { unit: 'cents', value_cents: 1202 },
  pmss: { unit: 'cents', value_cents: 400_500 },
  rgdu_smic_reference: { unit: 'cents', value_cents: 1202 },
  rgdu_t_min: { unit: 'factor', value_decimal: '0.0200' },
  rgdu_t_delta_under_50: { unit: 'factor', value_decimal: '0.3781' },
  rgdu_t_delta_50_or_more: { unit: 'factor', value_decimal: '0.3821' },
  rgdu_exponent: { unit: 'factor', value_decimal: '1.7500' },
  rgdu_smic_ceiling_multiplier: { unit: 'factor', value_decimal: '3' },
  csg_base_abatement: { unit: 'rate', value_decimal: '1.7500' },
  csg_base_abatement_pmss_ceiling: { unit: 'factor', value_decimal: '4' },
};

/** Every contribution code but the two the fixture spells out: the contract requires all of them. */
const OTHER_CODES = ContributionCodeSchema.options.filter(
  (code) => code !== 'vieillesse_plafonnee' && code !== 'apec',
);

async function insertRateSet(
  label: string,
  validFrom: string,
  validTo: string,
  options: { smicHourlyCents?: number; constants?: typeof CONSTANT_ROWS } = {},
): Promise<string> {
  const { sql } = testDb;
  const [row] = await sql<{ id: string }[]>`insert into rate_sets ${sql({
    label,
    valid_from: validFrom,
    valid_to: validTo,
  })} returning id`;
  if (!row) throw new Error('No rate set inserted');
  const constants = options.constants ?? {
    ...CONSTANT_ROWS,
    smic_hourly: { unit: 'cents', value_cents: options.smicHourlyCents ?? 1202 },
  };
  for (const [code, value] of Object.entries(constants)) {
    await sql`insert into constants ${sql({
      rate_set_id: row.id,
      code,
      unit: value.unit,
      value_cents: value.value_cents ?? null,
      value_decimal: value.value_decimal ?? null,
    })}`;
  }
  await sql`insert into rates ${sql([
    {
      rate_set_id: row.id,
      code: 'vieillesse_plafonnee',
      label: 'Sécurité sociale plafonnée',
      base_kind: 'T1',
      employee_rate: '6.9000',
      employer_rate: '8.5500',
      ceiling_multiplier: null,
      condition: 'always',
    },
    {
      rate_set_id: row.id,
      code: 'apec',
      label: 'APEC',
      base_kind: 'brut',
      employee_rate: '0.0240',
      employer_rate: '0.0360',
      ceiling_multiplier: '4.0000',
      condition: 'cadre',
    },
    ...OTHER_CODES.map((code) => ({
      rate_set_id: row.id,
      code,
      label: `Cotisation ${code}`,
      base_kind: 'brut',
      employee_rate: '0.1000',
      employer_rate: '1.0000',
      ceiling_multiplier: null,
      condition: 'always',
    })),
  ])}`;
  await sql`insert into pas_neutral_grid ${sql([
    {
      rate_set_id: row.id,
      zone: 'mainland',
      lower_bound_cents: 163_500,
      upper_bound_cents: null,
      rate: '0.5000',
    },
    {
      rate_set_id: row.id,
      zone: 'mainland',
      lower_bound_cents: 0,
      upper_bound_cents: 163_500,
      rate: '0',
    },
    {
      rate_set_id: row.id,
      zone: 'guyane_mayotte',
      lower_bound_cents: 0,
      upper_bound_cents: null,
      rate: '0',
    },
  ])}`;
  return row.id;
}

/** January to May, then June to December 2026: the SMIC changes on June 1st. */
async function insertYear(): Promise<{ spring: string; summer: string }> {
  const spring = await insertRateSet('2026 — janvier à mai', '2026-01-01', '2026-05-31');
  const summer = await insertRateSet('2026 — juin à décembre', '2026-06-01', '2026-12-31', {
    smicHourlyCents: 1231,
  });
  return { spring, summer };
}

describe('getRateSet', () => {
  it('returns the rate set in effect in the middle of its period', async () => {
    const { spring } = await insertYear();
    const rateSet = await repository.getRateSet('2026-03-15');
    expect(rateSet.id).toBe(spring);
    expect(rateSet.constants.smic_hourly).toBe(1202);
  });

  it('includes both bounds of a period', async () => {
    const { spring, summer } = await insertYear();
    expect((await repository.getRateSet('2026-01-01')).id).toBe(spring);
    expect((await repository.getRateSet('2026-05-31')).id).toBe(spring);
    expect((await repository.getRateSet('2026-06-01')).id).toBe(summer);
    expect((await repository.getRateSet('2026-12-31')).id).toBe(summer);
    expect((await repository.getRateSet('2026-06-01')).constants.smic_hourly).toBe(1231);
  });

  it('throws RateSetNotFoundError outside every period', async () => {
    await insertYear();
    await expect(repository.getRateSet('2025-12-31')).rejects.toBeInstanceOf(RateSetNotFoundError);
    await expect(repository.getRateSet('2027-01-01')).rejects.toBeInstanceOf(RateSetNotFoundError);
  });

  it('throws RateSetNotFoundError in a gap between two periods', async () => {
    await insertRateSet('2026 — janvier à avril', '2026-01-01', '2026-04-30');
    await insertRateSet('2026 — juin à décembre', '2026-06-01', '2026-12-31');
    await expect(repository.getRateSet('2026-05-15')).rejects.toBeInstanceOf(RateSetNotFoundError);
  });

  it('throws RateSetNotFoundError when no rate set exists', async () => {
    await expect(repository.getRateSet('2026-03-15')).rejects.toBeInstanceOf(RateSetNotFoundError);
  });

  it('throws when several rate sets cover the date', async () => {
    // The exclusion constraint forbids overlaps: lift it to reach the repository's own check.
    await testDb.sql`alter table rate_sets drop constraint rate_sets_no_overlap`;
    try {
      await insertRateSet('2026', '2026-01-01', '2026-12-31');
      await insertRateSet('2026 — doublon', '2026-03-01', '2026-03-31');
      await expect(repository.getRateSet('2026-03-15')).rejects.toBeInstanceOf(
        AmbiguousRateSetError,
      );
      expect((await repository.getRateSet('2026-04-01')).label).toBe('2026');
    } finally {
      await testDb.reset();
      await testDb.sql`alter table rate_sets add constraint rate_sets_no_overlap
        exclude using gist (daterange(valid_from, valid_to, '[]') with &&)`;
    }
  });

  it('refuses a date that is not a calendar date', async () => {
    await expect(repository.getRateSet('2026-02-30')).rejects.toThrow(RangeError);
    await expect(repository.getRateSet('15/03/2026')).rejects.toThrow(RangeError);
  });

  it('maps rates, constants and the PAS grid to integers, never floats', async () => {
    const { spring } = await insertYear();
    const rateSet = await repository.getRateSet('2026-03-15');
    expect(rateSet).toEqual({
      id: spring,
      label: '2026 — janvier à mai',
      validFrom: '2026-01-01',
      validTo: '2026-05-31',
      // In the order of the contract's codes, whatever the database collation.
      contributions: ContributionCodeSchema.options.map((code) => {
        if (code === 'apec') {
          return {
            code: 'apec',
            label: 'APEC',
            baseKind: 'brut',
            employeeRate: rateFromPercent('0.024'),
            employerRate: rateFromPercent('0.036'),
            ceilingMultiplier: 40_000,
            condition: 'cadre',
          };
        }
        if (code === 'vieillesse_plafonnee') {
          return {
            code: 'vieillesse_plafonnee',
            label: 'Sécurité sociale plafonnée',
            baseKind: 'T1',
            employeeRate: rateFromPercent('6.9'),
            employerRate: rateFromPercent('8.55'),
            ceilingMultiplier: null,
            condition: 'always',
          };
        }
        return {
          code,
          label: `Cotisation ${code}`,
          baseKind: 'brut',
          employeeRate: rateFromPercent('0.1'),
          employerRate: rateFromPercent('1'),
          ceilingMultiplier: null,
          condition: 'always',
        };
      }),
      constants: {
        smic_hourly: 1202,
        pmss: 400_500,
        rgdu_smic_reference: 1202,
        rgdu_t_min: 200,
        rgdu_t_delta_under_50: 3781,
        rgdu_t_delta_50_or_more: 3821,
        rgdu_exponent: 17_500,
        rgdu_smic_ceiling_multiplier: 30_000,
        csg_base_abatement: rateFromPercent('1.75'),
        csg_base_abatement_pmss_ceiling: 40_000,
      },
      // Sorted by zone, then lower bound.
      pasNeutralGrid: [
        { zone: 'guyane_mayotte', lowerBound: 0, upperBound: null, rate: 0 },
        { zone: 'mainland', lowerBound: 0, upperBound: 163_500, rate: 0 },
        { zone: 'mainland', lowerBound: 163_500, upperBound: null, rate: rateFromPercent('0.5') },
      ],
    });
  });

  it('fails on a rate set missing a constant the engine needs', async () => {
    const withoutPmss = Object.fromEntries(
      Object.entries(CONSTANT_ROWS).filter(([code]) => code !== 'pmss'),
    );
    await insertRateSet('2026', '2026-01-01', '2026-12-31', { constants: withoutPmss });
    await expect(repository.getRateSet('2026-03-15')).rejects.toThrow();
  });

  it('fails on a constant stored in another unit than the contract says', async () => {
    await insertRateSet('2026', '2026-01-01', '2026-12-31', {
      constants: { ...CONSTANT_ROWS, pmss: { unit: 'factor', value_decimal: '4005' } },
    });
    await expect(repository.getRateSet('2026-03-15')).rejects.toThrow(/pmss/);
  });
});

describe('getRateSetWithFallback', () => {
  it('returns the rate set in effect when one covers the date, without a warning', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { summer } = await insertYear();
      expect((await repository.getRateSetWithFallback('2026-06-01'))?.id).toBe(summer);
      expect(warn).not.toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it('falls back on the latest rate set after it, warning with the date and its id only', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { summer } = await insertYear();
      const rateSet = await repository.getRateSetWithFallback('2027-02-01');
      expect(rateSet?.id).toBe(summer);
      expect(rateSet?.constants.smic_hourly).toBe(1231);
      expect(warn).toHaveBeenCalledTimes(1);
      const logged = warn.mock.calls[0]?.map(String).join(' ') ?? '';
      expect(logged).toContain('2027-02-01');
      expect(logged).toContain(summer);
    } finally {
      warn.mockRestore();
    }
  });

  it('returns null before the first rate set', async () => {
    await insertYear();
    expect(await repository.getRateSetWithFallback('2025-12-31')).toBeNull();
  });

  it('returns null when no rate set exists', async () => {
    expect(await repository.getRateSetWithFallback('2026-03-15')).toBeNull();
  });

  it('still throws RateSetNotFoundError in a gap between two periods', async () => {
    await insertRateSet('2026 — janvier à avril', '2026-01-01', '2026-04-30');
    await insertRateSet('2026 — juin à décembre', '2026-06-01', '2026-12-31');
    await expect(repository.getRateSetWithFallback('2026-05-15')).rejects.toBeInstanceOf(
      RateSetNotFoundError,
    );
  });

  it('leaves getRateSet strict after the latest rate set', async () => {
    await insertYear();
    expect(await repository.getRateSetWithFallback('2027-01-01')).not.toBeNull();
    await expect(repository.getRateSet('2027-01-01')).rejects.toBeInstanceOf(RateSetNotFoundError);
  });
});

describe('contract and database enums', () => {
  it('declare the same values', () => {
    expect(RateBaseKindSchema.options).toEqual(schema.rateBaseKind.enumValues);
    expect(RateConditionSchema.options).toEqual(schema.rateCondition.enumValues);
    expect(PasZoneSchema.options).toEqual(schema.pasZone.enumValues);
    expect([...new Set(Object.values(CONSTANT_UNITS))].sort()).toEqual(
      [...schema.constantUnit.enumValues].sort(),
    );
  });
});

describe('getRateSetWithFallback on the last day of the reference', () => {
  it('reads the latest set on its last day without a warning, and falls back the day after', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const { summer } = await insertYear();
      expect((await repository.getRateSetWithFallback('2026-12-31'))?.id).toBe(summer);
      expect(warn).not.toHaveBeenCalled();
      expect((await repository.getRateSetWithFallback('2027-01-01'))?.id).toBe(summer);
      expect(warn).toHaveBeenCalledTimes(1);
    } finally {
      warn.mockRestore();
    }
  });
});
