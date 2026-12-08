/**
 * The versioned rate reference (M3-US1): reference data shared by every company, so these tables
 * have no `company_id`. A rate set covers a period of effect; its rates, constants and PAS
 * neutral grid all belong to it, since several parameters change during the year (PRD annex).
 *
 * Rate sets never overlap. Drizzle cannot declare an exclusion constraint, so
 * `rate_sets_no_overlap` is written by hand in migration 0005_rate_sets.sql:
 * `EXCLUDE USING gist (daterange(valid_from, valid_to, '[]') WITH &&)`. It needs no extension, so it
 * runs on Postgres and PGlite alike.
 *
 * Percentages are `numeric(7,4)`, the scale of `Rate` (packages/contracts/src/money.ts). numeric
 * accepts NaN, which Postgres sorts above every number: each range check also excludes it.
 */
import { sql, type SQL } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  numeric,
  pgEnum,
  pgTable,
  text,
  unique,
  uuid,
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

/** Base a rate applies to: gross pay, social security tranches, CSG/CRDS base, whole pay. */
export const rateBaseKind = pgEnum('rate_base_kind', ['brut', 'T1', 'T2', 'csg_base', 'total']);
/** When a rate applies: always, by employee status, or when the gross pay is above the PMSS. */
export const rateCondition = pgEnum('rate_condition', [
  'always',
  'cadre',
  'non_cadre',
  'above_pmss',
]);
/** Unit of a constant: cents (in `value_cents`), a percentage (`Rate` scale) or a plain factor. */
export const constantUnit = pgEnum('constant_unit', ['cents', 'rate', 'factor']);
/** Zones of the PAS neutral rate grid, in alphabetical order (enums sort by declaration). */
export const pasZone = pgEnum('pas_zone', [
  'guadeloupe_martinique_reunion',
  'guyane_mayotte',
  'mainland',
]);

const percentage = () => numeric({ precision: 7, scale: 4 });

function percentRange(column: AnyPgColumn): SQL {
  return sql`${column} between 0 and 100 and ${column} <> 'NaN'`;
}

/** Snake case starting lowercase; later segments may be uppercase, as tranches: `agirc_arrco_T1`. */
function snakeCase(column: AnyPgColumn): SQL {
  return sql`${column} ~ '^[a-z][a-z0-9]*(_[a-zA-Z0-9]+)*$'`;
}

export const rateSets = pgTable(
  'rate_sets',
  {
    id: uuid().defaultRandom().primaryKey(),
    label: text().notNull(),
    validFrom: date({ mode: 'string' }).notNull(),
    /** Last day of effect, included: every set has an explicit end. */
    validTo: date({ mode: 'string' }).notNull(),
  },
  (table) => [
    check('rate_sets_label_not_blank', sql`${table.label} ~ '[^[:space:]]'`),
    check('rate_sets_valid_to_after_valid_from', sql`${table.validTo} >= ${table.validFrom}`),
  ],
);

const rateSetId = () =>
  uuid()
    .notNull()
    .references(() => rateSets.id, { onDelete: 'cascade' });

export const rates = pgTable(
  'rates',
  {
    id: uuid().defaultRandom().primaryKey(),
    rateSetId: rateSetId(),
    /** Stable identifier read by the payroll engine, e.g. `vieillesse_plafonnee`. */
    code: text().notNull(),
    /** Payslip label, in French. */
    label: text().notNull(),
    baseKind: rateBaseKind().notNull(),
    employeeRate: percentage().default('0').notNull(),
    employerRate: percentage().default('0').notNull(),
    /** Caps the base at this multiple of the PMSS (APEC: 4); null means no cap. */
    ceilingMultiplier: numeric({ precision: 7, scale: 4 }),
    condition: rateCondition().default('always').notNull(),
  },
  (table) => [
    unique('rates_rate_set_id_code_unique').on(table.rateSetId, table.code),
    check('rates_code_snake_case', snakeCase(table.code)),
    check('rates_label_not_blank', sql`${table.label} ~ '[^[:space:]]'`),
    check('rates_employee_rate_range', percentRange(table.employeeRate)),
    check('rates_employer_rate_range', percentRange(table.employerRate)),
    check(
      'rates_ceiling_multiplier_positive',
      sql`${table.ceilingMultiplier} > 0 and ${table.ceilingMultiplier} <> 'NaN'`,
    ),
  ],
);

export const constants = pgTable(
  'constants',
  {
    id: uuid().defaultRandom().primaryKey(),
    rateSetId: rateSetId(),
    /** Stable identifier read by the payroll engine, e.g. `smic_hourly`, `pmss`. */
    code: text().notNull(),
    unit: constantUnit().notNull(),
    /** Set only when `unit` is `cents`: money is a `bigint` in cents (`Cents`). */
    valueCents: bigint({ mode: 'number' }),
    /** Set only for the `rate` and `factor` units. A string: numeric is exact. */
    valueDecimal: numeric({ precision: 20, scale: 4 }),
  },
  (table) => [
    unique('constants_rate_set_id_code_unique').on(table.rateSetId, table.code),
    check('constants_code_snake_case', snakeCase(table.code)),
    // Exactly one value is set, the one the unit calls for.
    check(
      'constants_value_matches_unit',
      sql`(${table.unit} = 'cents') = (${table.valueCents} is not null) and (${table.unit} = 'cents') = (${table.valueDecimal} is null)`,
    ),
    // Up to Number.MAX_SAFE_INTEGER: bigint mode 'number' would round anything larger.
    check('constants_value_cents_range', sql`${table.valueCents} between 0 and 9007199254740991`),
    check(
      'constants_value_decimal_not_negative',
      sql`${table.valueDecimal} >= 0 and ${table.valueDecimal} <> 'NaN'`,
    ),
    check('constants_rate_range', sql`${table.unit} <> 'rate' or ${table.valueDecimal} <= 100`),
  ],
);

/** One bracket of the PAS neutral rate grid: monthly taxable pay from the lower bound included. */
export const pasNeutralGrid = pgTable(
  'pas_neutral_grid',
  {
    id: uuid().defaultRandom().primaryKey(),
    rateSetId: rateSetId(),
    zone: pasZone().notNull(),
    lowerBoundCents: bigint({ mode: 'number' }).notNull(),
    /** Excluded; null for the last bracket. */
    upperBoundCents: bigint({ mode: 'number' }),
    rate: percentage().notNull(),
  },
  (table) => [
    unique('pas_neutral_grid_rate_set_id_zone_lower_bound_unique').on(
      table.rateSetId,
      table.zone,
      table.lowerBoundCents,
    ),
    check(
      'pas_neutral_grid_lower_bound_range',
      sql`${table.lowerBoundCents} between 0 and 9007199254740991`,
    ),
    check(
      'pas_neutral_grid_upper_above_lower',
      sql`${table.upperBoundCents} > ${table.lowerBoundCents} and ${table.upperBoundCents} <= 9007199254740991`,
    ),
    check('pas_neutral_grid_rate_range', percentRange(table.rate)),
  ],
);
