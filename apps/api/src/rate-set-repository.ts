/**
 * Reads the versioned rate reference (M3-US1): `getRateSet(date)` returns the one rate set in
 * effect at a date, both bounds of its period included, as the `RateSet` contract the payroll
 * engine consumes. Rate sets are reference data shared by every company: no `companyId` filter.
 */
import {
  CONSTANT_UNITS,
  ConstantCodeSchema,
  ContributionCodeSchema,
  RateSetSchema,
  cents,
  factorFromDecimal,
  rateFromPercent,
  type RateSet,
} from '@payli/contracts';
import { schema } from '@payli/db';
import { and, asc, desc, eq, gte, lte, min } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { z } from 'zod';

const { constants, pasNeutralGrid, rates, rateSets } = schema;

type Database = PostgresJsDatabase<typeof schema>;

/** No rate set covers the date. */
export class RateSetNotFoundError extends Error {
  readonly date: string;

  constructor(date: string) {
    super(`No rate set in effect on ${date}`);
    this.name = 'RateSetNotFoundError';
    this.date = date;
  }
}

/** Several rate sets cover the date: the reference data are inconsistent. */
export class AmbiguousRateSetError extends Error {
  readonly date: string;

  constructor(date: string) {
    super(`Several rate sets in effect on ${date}`);
    this.name = 'AmbiguousRateSetError';
    this.date = date;
  }
}

export interface RateSetRepository {
  /**
   * The rate set in effect on `date` (`YYYY-MM-DD`). Throws `RangeError` for an invalid date,
   * `RateSetNotFoundError` when none covers it, `AmbiguousRateSetError` when several do.
   */
  getRateSet: (date: string) => Promise<RateSet>;
  /**
   * For the SMIC check of employees (M2-US1): `getRateSet(date)`, except after the latest rate
   * set, where it returns that latest set and logs a warning, and before the first one (or with
   * none), where it returns null: nothing to check against. A gap between two sets still throws
   * `RateSetNotFoundError`. `getRateSet` itself stays strict.
   */
  getRateSetWithFallback: (date: string) => Promise<RateSet | null>;
}

const DateSchema = z.iso.date();

type ConstantRow = typeof constants.$inferSelect;

function constantValue(row: ConstantRow): number {
  const code = ConstantCodeSchema.safeParse(row.code);
  if (!code.success) {
    throw new Error(`Unknown constant "${row.code}" in rate set ${row.rateSetId}`);
  }
  const unit = CONSTANT_UNITS[code.data];
  if (row.unit !== unit) {
    throw new Error(`Constant "${row.code}" is stored in ${row.unit}, ${unit} expected`);
  }
  if (unit === 'cents') {
    return cents(row.valueCents ?? Number.NaN);
  }
  const decimal = row.valueDecimal ?? '';
  return unit === 'rate' ? rateFromPercent(decimal) : factorFromDecimal(decimal);
}

/**
 * Contributions in the order the contract lists their codes: stable whatever the database
 * collation, which sorts `agirc_arrco_T1` differently from one locale to another. Unknown codes
 * go last, and the contract then refuses them.
 */
function byContractOrder(a: { code: string }, b: { code: string }): number {
  const position = (code: string) => {
    const index = (ContributionCodeSchema.options as readonly string[]).indexOf(code);
    return index === -1 ? Number.MAX_SAFE_INTEGER : index;
  };
  return position(a.code) - position(b.code);
}

export function createRateSetRepository(db: Database): RateSetRepository {
  const repository: RateSetRepository = {
    async getRateSet(date) {
      if (!DateSchema.safeParse(date).success) {
        throw new RangeError(`Invalid date: "${date}" (YYYY-MM-DD expected)`);
      }
      const matches = await db
        .select()
        .from(rateSets)
        .where(and(lte(rateSets.validFrom, date), gte(rateSets.validTo, date)))
        .limit(2);
      const [set] = matches;
      if (!set) {
        throw new RateSetNotFoundError(date);
      }
      if (matches.length > 1) {
        throw new AmbiguousRateSetError(date);
      }

      const [rateRows, constantRows, bracketRows] = await Promise.all([
        db.select().from(rates).where(eq(rates.rateSetId, set.id)),
        db.select().from(constants).where(eq(constants.rateSetId, set.id)),
        db
          .select()
          .from(pasNeutralGrid)
          .where(eq(pasNeutralGrid.rateSetId, set.id))
          .orderBy(asc(pasNeutralGrid.zone), asc(pasNeutralGrid.lowerBoundCents)),
      ]);

      // The contract checks the codes, the completeness of the constants and the integer types.
      return RateSetSchema.parse({
        id: set.id,
        label: set.label,
        validFrom: set.validFrom,
        validTo: set.validTo,
        contributions: rateRows.sort(byContractOrder).map((row) => ({
          code: row.code,
          label: row.label,
          baseKind: row.baseKind,
          employeeRate: rateFromPercent(row.employeeRate),
          employerRate: rateFromPercent(row.employerRate),
          ceilingMultiplier:
            row.ceilingMultiplier === null ? null : factorFromDecimal(row.ceilingMultiplier),
          condition: row.condition,
        })),
        constants: Object.fromEntries(constantRows.map((row) => [row.code, constantValue(row)])),
        pasNeutralGrid: bracketRows.map((row) => ({
          zone: row.zone,
          lowerBound: row.lowerBoundCents,
          upperBound: row.upperBoundCents,
          rate: rateFromPercent(row.rate),
        })),
      });
    },

    async getRateSetWithFallback(date) {
      try {
        return await repository.getRateSet(date);
      } catch (error) {
        if (!(error instanceof RateSetNotFoundError)) throw error;
      }
      const [[latest], [first]] = await Promise.all([
        db
          .select({ id: rateSets.id, validFrom: rateSets.validFrom, validTo: rateSets.validTo })
          .from(rateSets)
          .orderBy(desc(rateSets.validTo))
          .limit(1),
        db.select({ validFrom: min(rateSets.validFrom) }).from(rateSets),
      ]);
      if (!latest || !first?.validFrom || date < first.validFrom) return null;
      if (date < latest.validTo) throw new RateSetNotFoundError(date);
      // The date and the set id only: nothing of the employee being checked.
      console.warn(`No rate set in effect on ${date}: falling back on rate set ${latest.id}`);
      return repository.getRateSet(latest.validFrom);
    },
  };
  return repository;
}
