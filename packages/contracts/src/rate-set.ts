/**
 * The rate set the payroll engine consumes (M3-US1): every contribution rate, constant and PAS
 * neutral rate bracket in effect over one period. The API reads it from the `rate_sets`, `rates`,
 * `constants` and `pas_neutral_grid` tables (packages/db/src/schema/rate-set.ts) with
 * `getRateSet(date)`.
 *
 * No float anywhere: amounts are `Cents`, percentages `Rate`, and plain multipliers or
 * coefficients `Factor`, an integer in ten-thousandths (the scale of the `numeric(…, 4)` columns).
 */
import { z } from 'zod';

import { CentsSchema, RATE_SCALE, RateSchema } from './money.ts';

/** Denominator of `Factor`: 10_000 ten-thousandths = 1. */
export const FACTOR_SCALE = 10_000;

export const FactorSchema = z.int().min(0).max(Number.MAX_SAFE_INTEGER).brand<'Factor'>();
export type Factor = z.infer<typeof FactorSchema>;

/** Builds a `Factor` from a safe, non-negative integer in ten-thousandths. Throws `RangeError`. */
export function factor(value: number): Factor {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`Invalid factor: ${String(value)} (integer in ten-thousandths expected)`);
  }
  return value as Factor;
}

const DECIMAL_PATTERN = /^(\d+)(?:\.(\d{1,4}))?$/;

/** Reads an exact non-negative decimal, as Postgres returns a `numeric(…, 4)`: `"1.7500"`, `"3"`. */
export function factorFromDecimal(decimal: string): Factor {
  const match = DECIMAL_PATTERN.exec(decimal);
  if (!match) {
    throw new RangeError(`Invalid decimal: "${decimal}" (format 123.4567 expected)`);
  }
  const [, units = '0', decimals = ''] = match;
  const value = BigInt(units) * BigInt(FACTOR_SCALE) + BigInt(decimals.padEnd(4, '0'));
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError(`Decimal out of range: "${decimal}"`);
  }
  return factor(Number(value));
}

/**
 * Codes of the contributions the payroll engine computes, as stored in `rates.code`. Stable: the
 * seeds and the engine both read them.
 */
export const ContributionCodeSchema = z.enum([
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
export type ContributionCode = z.infer<typeof ContributionCodeSchema>;

/**
 * Constants of a rate set, as stored in `constants.code`, with the unit each one is stored in.
 * Stable: the seeds, the SMIC check of employees (M2-US1) and the engine read them.
 *
 * No threshold for the reduced maladie and allocations familiales rates: 2026 removes those
 * reduced rates (PRD M3-US3). Every constant here is required in every set, so a constant that
 * only some periods need will have to be optional.
 */
export const CONSTANT_UNITS = {
  /** Gross hourly SMIC. */
  smic_hourly: 'cents',
  /** Monthly social security ceiling (PMSS). */
  pmss: 'cents',
  /** Hourly SMIC the RGDU formula uses (frozen at 12.02 € for 2026). */
  rgdu_smic_reference: 'cents',
  /** RGDU minimum coefficient (Tmin). */
  rgdu_t_min: 'factor',
  /** RGDU Tdelta for employers under 50 employees (FNAL 0.10 %). */
  rgdu_t_delta_under_50: 'factor',
  /** RGDU Tdelta for employers of 50 employees or more (FNAL 0.50 %). */
  rgdu_t_delta_50_or_more: 'factor',
  /** RGDU exponent (P). */
  rgdu_exponent: 'factor',
  /** Pay, in multiples of the SMIC, from which the RGDU is zero. */
  rgdu_smic_ceiling_multiplier: 'factor',
  /** Abatement on gross pay for the CSG/CRDS base (1.75 %: the base is 98.25 % of gross pay). */
  csg_base_abatement: 'rate',
  /** The abatement applies up to this multiple of the PMSS. */
  csg_base_abatement_pmss_ceiling: 'factor',
} as const satisfies Record<string, 'cents' | 'rate' | 'factor'>;

export type ConstantCode = keyof typeof CONSTANT_UNITS;
export const ConstantCodeSchema = z.enum(
  Object.keys(CONSTANT_UNITS) as [ConstantCode, ...ConstantCode[]],
);

/** A percentage as the reference stores it: from 0 to 100 %, as the database checks. */
const StoredRateSchema = RateSchema.refine((value) => value >= 0 && value <= RATE_SCALE, {
  error: 'Expected a rate from 0 to 100 %',
});
/** An amount of the reference: never negative, as the database checks. */
const StoredCentsSchema = CentsSchema.refine((value) => value >= 0, {
  error: 'Expected a non-negative amount',
});

const UNIT_SCHEMAS = { cents: StoredCentsSchema, rate: StoredRateSchema, factor: FactorSchema };

type ConstantShape = {
  [Code in ConstantCode]: (typeof UNIT_SCHEMAS)[(typeof CONSTANT_UNITS)[Code]];
};

/** Every constant is required, and no other is accepted. */
export const RateSetConstantsSchema = z.strictObject(
  Object.fromEntries(
    Object.entries(CONSTANT_UNITS).map(([code, unit]) => [code, UNIT_SCHEMAS[unit]]),
  ) as ConstantShape,
);
export type RateSetConstants = z.infer<typeof RateSetConstantsSchema>;

/** Values of the database enums of the same name. */
export const RateBaseKindSchema = z.enum(['brut', 'T1', 'T2', 'csg_base', 'total']);
export type RateBaseKind = z.infer<typeof RateBaseKindSchema>;
export const RateConditionSchema = z.enum(['always', 'cadre', 'non_cadre', 'above_pmss']);
export type RateCondition = z.infer<typeof RateConditionSchema>;
export const PasZoneSchema = z.enum([
  'guadeloupe_martinique_reunion',
  'guyane_mayotte',
  'mainland',
]);
export type PasZone = z.infer<typeof PasZoneSchema>;

export const ContributionRateSchema = z.object({
  code: ContributionCodeSchema,
  /** Payslip label, in French. */
  label: z.string().min(1),
  baseKind: RateBaseKindSchema,
  employeeRate: StoredRateSchema,
  employerRate: StoredRateSchema,
  /** Caps the base at this multiple of the PMSS; null means no cap. */
  ceilingMultiplier: FactorSchema.refine((value) => value > 0, {
    error: 'Expected a positive multiplier',
  }).nullable(),
  condition: RateConditionSchema,
});
export type ContributionRate = z.infer<typeof ContributionRateSchema>;

/** One bracket of the PAS neutral rate grid: monthly taxable pay from `lowerBound` included. */
export const PasNeutralBracketSchema = z
  .object({
    zone: PasZoneSchema,
    lowerBound: StoredCentsSchema,
    /** Excluded; null for the last bracket. */
    upperBound: StoredCentsSchema.nullable(),
    rate: StoredRateSchema,
  })
  .refine((bracket) => bracket.upperBound === null || bracket.upperBound > bracket.lowerBound, {
    path: ['upperBound'],
  });
export type PasNeutralBracket = z.infer<typeof PasNeutralBracketSchema>;

/**
 * Within each zone, the brackets start at 0, follow each other without gap or overlap and end
 * with an open bracket: every taxable pay falls in exactly one. The mainland grid is required;
 * the overseas zones are optional (the 2026 reference holds mainland only).
 */
function checkBracketsContiguous(brackets: PasNeutralBracket[], context: z.RefinementCtx): void {
  for (const zone of PasZoneSchema.options) {
    const inZone = brackets
      .filter((bracket) => bracket.zone === zone)
      .sort((a, b) => a.lowerBound - b.lowerBound);
    let expectedLower: number | null = 0;
    for (const bracket of inZone) {
      if (bracket.lowerBound !== expectedLower) {
        context.addIssue({
          code: 'custom',
          message: `PAS brackets of ${zone} must start at 0 and follow each other`,
        });
        return;
      }
      expectedLower = bracket.upperBound;
    }
    if (zone === 'mainland' && inZone.length === 0) {
      context.addIssue({ code: 'custom', message: 'The mainland PAS grid is required' });
    } else if (inZone.length > 0 && expectedLower !== null) {
      context.addIssue({
        code: 'custom',
        message: `The last PAS bracket of ${zone} must be open`,
      });
    }
  }
}

export const RateSetSchema = z
  .object({
    id: z.uuid(),
    label: z.string().min(1),
    /** First day of effect, included. */
    validFrom: z.iso.date(),
    /** Last day of effect, included. */
    validTo: z.iso.date(),
    contributions: z
      .array(ContributionRateSchema)
      .refine(
        (rates) => new Set(rates.map((rate) => rate.code)).size === rates.length,
        'Each contribution code appears once',
      )
      // Codes are known and unique: as many as the contract lists means every one is present.
      .refine(
        (rates) => rates.length === ContributionCodeSchema.options.length,
        'Every contribution code the engine expects is required',
      ),
    constants: RateSetConstantsSchema,
    pasNeutralGrid: z.array(PasNeutralBracketSchema).superRefine(checkBracketsContiguous),
  })
  .refine((set) => set.validTo >= set.validFrom, { path: ['validTo'] });
export type RateSet = z.infer<typeof RateSetSchema>;
