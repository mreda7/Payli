import { describe, expect, it } from 'vitest';

import { rateFromPercent } from './money.ts';
import {
  CONSTANT_UNITS,
  ConstantCodeSchema,
  ContributionCodeSchema,
  RateSetSchema,
  factor,
  factorFromDecimal,
} from './rate-set.ts';

/** Format of `rates.code` and `constants.code` in packages/db/src/schema/rate-set.ts. */
const DB_CODE_FORMAT = /^[a-z][a-z0-9]*(_[a-zA-Z0-9]+)*$/;

const validConstants = {
  smic_hourly: 1202,
  pmss: 400_500,
  rgdu_smic_reference: 1202,
  rgdu_t_min: 200,
  rgdu_t_delta_under_50: 3781,
  rgdu_t_delta_50_or_more: 3821,
  rgdu_exponent: 17_500,
  rgdu_smic_ceiling_multiplier: 30_000,
  csg_base_abatement: 17_500,
  csg_base_abatement_pmss_ceiling: 40_000,
};

/** Every contribution code but the two the fixture spells out: the contract requires all of them. */
const otherContributions = ContributionCodeSchema.options
  .filter((code) => code !== 'vieillesse_plafonnee' && code !== 'apec')
  .map((code) => ({
    code,
    label: `Cotisation ${code}`,
    baseKind: 'brut',
    employeeRate: 1000,
    employerRate: 10_000,
    ceilingMultiplier: null,
    condition: 'always',
  }));

const validRateSet = {
  id: '0b6f1e3c-8f43-4c5e-9d0a-0d6d2f6c1a11',
  label: '2026 — janvier à mai',
  validFrom: '2026-01-01',
  validTo: '2026-05-31',
  contributions: [
    {
      code: 'vieillesse_plafonnee',
      label: 'Sécurité sociale plafonnée',
      baseKind: 'T1',
      employeeRate: 69_000,
      employerRate: 85_500,
      ceilingMultiplier: null,
      condition: 'always',
    },
    {
      code: 'apec',
      label: 'APEC',
      baseKind: 'brut',
      employeeRate: 240,
      employerRate: 360,
      ceilingMultiplier: 40_000,
      condition: 'cadre',
    },
    ...otherContributions,
  ],
  constants: validConstants,
  pasNeutralGrid: [
    { zone: 'mainland', lowerBound: 0, upperBound: 163_500, rate: 0 },
    { zone: 'mainland', lowerBound: 163_500, upperBound: null, rate: 50_000 },
  ],
};

/** `validRateSet` with `patch` applied to its contribution at `index`. */
function withContribution(index: number, patch: Record<string, unknown>) {
  return {
    ...validRateSet,
    contributions: validRateSet.contributions.map((contribution, position) =>
      position === index ? { ...contribution, ...patch } : contribution,
    ),
  };
}

/** A copy of `record` without `key`. */
function withoutKey(record: object, key: string) {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
}

describe('ContributionCodeSchema', () => {
  it('lists every contribution the payroll engine expects', () => {
    expect(ContributionCodeSchema.options).toEqual([
      'vieillesse_plafonnee',
      'vieillesse_deplafonnee',
      'agirc_arrco_T1',
      'agirc_arrco_T2',
      'ceg_T1',
      'ceg_T2',
      'cet',
      'apec',
      'csg_deductible',
      'csg_non_deductible',
      'crds',
      'maladie',
      'allocations_familiales',
      'chomage',
      'ags',
      'fnal',
      'csa',
      'formation_professionnelle',
      'taxe_apprentissage',
      'dialogue_social',
      'prevoyance_cadre',
    ]);
  });

  it('only holds codes the rates table accepts', () => {
    for (const code of ContributionCodeSchema.options) {
      expect(code).toMatch(DB_CODE_FORMAT);
    }
  });
});

describe('ConstantCodeSchema', () => {
  it('keeps the codes later tickets read, each with its unit', () => {
    expect(CONSTANT_UNITS).toEqual({
      smic_hourly: 'cents',
      pmss: 'cents',
      rgdu_smic_reference: 'cents',
      rgdu_t_min: 'factor',
      rgdu_t_delta_under_50: 'factor',
      rgdu_t_delta_50_or_more: 'factor',
      rgdu_exponent: 'factor',
      rgdu_smic_ceiling_multiplier: 'factor',
      csg_base_abatement: 'rate',
      csg_base_abatement_pmss_ceiling: 'factor',
    });
    expect(ConstantCodeSchema.options).toEqual(Object.keys(CONSTANT_UNITS));
  });

  it('only holds codes the constants table accepts', () => {
    for (const code of ConstantCodeSchema.options) {
      expect(code).toMatch(DB_CODE_FORMAT);
    }
  });
});

describe('factor', () => {
  it('reads an exact numeric(…, 4) decimal in ten-thousandths', () => {
    expect(factorFromDecimal('1.75')).toBe(17_500);
    expect(factorFromDecimal('0.3781')).toBe(3781);
    expect(factorFromDecimal('4.0000')).toBe(40_000);
    expect(factorFromDecimal('0')).toBe(0);
  });

  it('refuses negatives, more than 4 decimals, exponents and unsafe integers', () => {
    expect(() => factorFromDecimal('-1')).toThrow(RangeError);
    expect(() => factorFromDecimal('0.12345')).toThrow(RangeError);
    expect(() => factorFromDecimal('1e3')).toThrow(RangeError);
    expect(() => factorFromDecimal('9999999999999999.0000')).toThrow(RangeError);
    expect(() => factor(1.5)).toThrow(RangeError);
    expect(() => factor(-1)).toThrow(RangeError);
  });
});

describe('RateSetSchema', () => {
  it('accepts a complete rate set', () => {
    const parsed = RateSetSchema.parse(validRateSet);
    expect(parsed.contributions[0]?.employeeRate).toBe(rateFromPercent('6.9'));
    expect(parsed.constants.pmss).toBe(400_500);
  });

  it('refuses a rate or an amount that is not an integer', () => {
    const floatRate = withContribution(0, { employeeRate: 6.9 });
    expect(RateSetSchema.safeParse(floatRate).success).toBe(false);

    const floatCents = { ...validRateSet, constants: { ...validConstants, pmss: 4005.5 } };
    expect(RateSetSchema.safeParse(floatCents).success).toBe(false);
  });

  it('refuses an unknown contribution code', () => {
    const unknown = withContribution(0, { code: 'vieillesse' });
    expect(RateSetSchema.safeParse(unknown).success).toBe(false);
  });

  it('refuses the same contribution code twice', () => {
    const twice = withContribution(1, { code: 'vieillesse_plafonnee' });
    expect(RateSetSchema.safeParse(twice).success).toBe(false);
  });

  it('refuses a missing or an unknown constant', () => {
    const missing = withoutKey(validConstants, 'pmss');
    expect(RateSetSchema.safeParse({ ...validRateSet, constants: missing }).success).toBe(false);
    expect(
      RateSetSchema.safeParse({
        ...validRateSet,
        constants: { ...validConstants, smic_horaire: 1202 },
      }).success,
    ).toBe(false);
  });

  it('refuses a period that ends before it starts', () => {
    expect(
      RateSetSchema.safeParse({ ...validRateSet, validFrom: '2026-06-01', validTo: '2026-05-31' })
        .success,
    ).toBe(false);
  });

  it('refuses a PAS bracket whose upper bound is not above its lower bound', () => {
    const inverted = {
      ...validRateSet,
      pasNeutralGrid: [{ zone: 'mainland', lowerBound: 0, upperBound: 0, rate: 0 }],
    };
    expect(RateSetSchema.safeParse(inverted).success).toBe(false);
  });

  it('refuses a negative rate or a rate above 100 %, as the database does', () => {
    expect(RateSetSchema.safeParse(withContribution(0, { employeeRate: -1 })).success).toBe(false);
    expect(RateSetSchema.safeParse(withContribution(0, { employerRate: 1_000_001 })).success).toBe(
      false,
    );
  });

  it('refuses a negative amount', () => {
    const negative = { ...validRateSet, constants: { ...validConstants, pmss: -1 } };
    expect(RateSetSchema.safeParse(negative).success).toBe(false);
  });

  it('refuses PAS brackets with a gap, an overlap, no 0 start or no open end in a zone', () => {
    const grids = [
      [
        { zone: 'mainland', lowerBound: 0, upperBound: 100_000, rate: 0 },
        { zone: 'mainland', lowerBound: 150_000, upperBound: null, rate: 50_000 },
      ],
      [
        { zone: 'mainland', lowerBound: 0, upperBound: 200_000, rate: 0 },
        { zone: 'mainland', lowerBound: 150_000, upperBound: null, rate: 50_000 },
      ],
      [{ zone: 'mainland', lowerBound: 100, upperBound: null, rate: 0 }],
      [{ zone: 'mainland', lowerBound: 0, upperBound: 100_000, rate: 0 }],
    ];
    for (const pasNeutralGrid of grids) {
      expect(RateSetSchema.safeParse({ ...validRateSet, pasNeutralGrid }).success).toBe(false);
    }
  });

  it('accepts PAS brackets in any order, zone by zone', () => {
    const pasNeutralGrid = [
      { zone: 'mainland', lowerBound: 163_500, upperBound: null, rate: 50_000 },
      { zone: 'guyane_mayotte', lowerBound: 0, upperBound: null, rate: 0 },
      { zone: 'mainland', lowerBound: 0, upperBound: 163_500, rate: 0 },
    ];
    expect(RateSetSchema.safeParse({ ...validRateSet, pasNeutralGrid }).success).toBe(true);
  });

  it('accepts the bounds of the stored ranges: 100 % and 0 €', () => {
    expect(RateSetSchema.safeParse(withContribution(0, { employerRate: 1_000_000 })).success).toBe(
      true,
    );
    const zero = { ...validRateSet, constants: { ...validConstants, pmss: 0 } };
    expect(RateSetSchema.safeParse(zero).success).toBe(true);
  });

  it('refuses a rate constant above 100 %', () => {
    const above = {
      ...validRateSet,
      constants: { ...validConstants, csg_base_abatement: 1_000_001 },
    };
    expect(RateSetSchema.safeParse(above).success).toBe(false);
  });

  it('refuses a ceiling multiplier of 0, as the database does', () => {
    expect(RateSetSchema.safeParse(withContribution(1, { ceilingMultiplier: 0 })).success).toBe(
      false,
    );
  });

  it('refuses a set missing a contribution code', () => {
    const missing = {
      ...validRateSet,
      contributions: validRateSet.contributions.filter(({ code }) => code !== 'crds'),
    };
    expect(RateSetSchema.safeParse(missing).success).toBe(false);
  });

  it('accepts a PAS grid with the mainland zone only', () => {
    expect(validRateSet.pasNeutralGrid.every(({ zone }) => zone === 'mainland')).toBe(true);
    expect(RateSetSchema.safeParse(validRateSet).success).toBe(true);
  });

  it('refuses a PAS grid without the mainland zone', () => {
    const pasNeutralGrid = [{ zone: 'guyane_mayotte', lowerBound: 0, upperBound: null, rate: 0 }];
    expect(RateSetSchema.safeParse({ ...validRateSet, pasNeutralGrid }).success).toBe(false);
  });

  it('refuses an overseas zone that is present but not contiguous', () => {
    const pasNeutralGrid = [
      ...validRateSet.pasNeutralGrid,
      { zone: 'guyane_mayotte', lowerBound: 0, upperBound: 100_000, rate: 0 },
    ];
    expect(RateSetSchema.safeParse({ ...validRateSet, pasNeutralGrid }).success).toBe(false);
  });
});
