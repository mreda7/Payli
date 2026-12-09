/**
 * The SMIC rule of employees (M2-US1-T4): the gross monthly base salary must reach the hourly
 * SMIC × the monthly hours. Pure and deterministic, on integers only: the clock and the rate set
 * are inputs.
 *
 * - Hours are typed in hundredths. When the nearest twelfth of an hour rounds back to the hours
 *   typed, the twelfth is used: 151.67 h is 35 × 52 / 12 = 1820 / 12 h, as the URSSAF monthly
 *   SMIC is computed, and 93.17 h is 1118 / 12 h. Otherwise the hundredths are kept as typed.
 * - Beyond 151.67 h the minimum is the full-time one: the overtime premium of structural extra
 *   hours is the payroll engine's job (M3), so this rule under-checks them on purpose.
 * - Young workers: 20 % off before 17, 10 % off from 17 to 18 (art. D3231-3 du Code du travail),
 *   by age on the reference date. The exception for six months of practice in the branch is not
 *   known here: under-checked on purpose.
 * - One rounding only, to the nearest cent, half up: the same `minimumSalary` is compared and
 *   shown.
 */
import { cents, roundHalfUp, type Cents, type SalaryBelowSmicDetails } from '@payli/contracts';

/** 151.67 h in hundredths: the legal full-time month. */
const FULL_TIME_HUNDREDTHS = 15_167;

/** Monthly hours as an exact fraction of an hour. */
interface Hours {
  numerator: bigint;
  denominator: bigint;
}

/** Hours typed in hundredths, read as the twelfth of an hour they stand for, if any. */
function exactHours(hundredths: number): Hours {
  const capped = Math.min(hundredths, FULL_TIME_HUNDREDTHS);
  const twelfths = roundHalfUp(BigInt(capped) * 12n, 100n);
  if (roundHalfUp(twelfths * 100n, 12n) === BigInt(capped)) {
    return { numerator: twelfths, denominator: 12n };
  }
  return { numerator: BigInt(capped), denominator: 100n };
}

/** The date someone turns `years` old; a 29 February birth falls on 1 March in a common year. */
function anniversary(birthDate: string, years: number): string {
  return `${String(Number(birthDate.slice(0, 4)) + years)}${birthDate.slice(4)}`;
}

/** Percentage of the SMIC due at the reference date: 80, 90 or 100. ISO dates compare as strings. */
function smicShare(birthDate: string, referenceDate: string): bigint {
  if (referenceDate < anniversary(birthDate, 17)) return 80n;
  if (referenceDate < anniversary(birthDate, 18)) return 90n;
  return 100n;
}

export interface SmicMinimumInput {
  /** Gross hourly SMIC (`Cents`). */
  smicHourly: number;
  /** Monthly hours, in hundredths of an hour. */
  monthlyHours: number;
  birthDate: string;
  referenceDate: string;
}

/** The gross monthly minimum for these hours, to the cent (half up). */
export function smicMinimumSalary({
  smicHourly,
  monthlyHours,
  birthDate,
  referenceDate,
}: SmicMinimumInput): Cents {
  const hours = exactHours(monthlyHours);
  const share = smicShare(birthDate, referenceDate);
  return cents(
    Number(roundHalfUp(BigInt(smicHourly) * hours.numerator * share, hours.denominator * 100n)),
  );
}

/** The fields of an employee the SMIC rule reads. */
export interface SmicCheckedEmployee {
  baseSalary: number;
  monthlyHours: number;
  birthDate: string;
}

/**
 * Checks the base salary against the SMIC of `rateSet` at `referenceDate`: null when it reaches
 * the minimum, else the details of the `422 SALARY_BELOW_SMIC` (public legal values only).
 */
export function checkSmic(
  employee: SmicCheckedEmployee,
  referenceDate: string,
  rateSet: { constants: { smic_hourly: number } },
): SalaryBelowSmicDetails | null {
  const smicHourly = rateSet.constants.smic_hourly;
  const minimumSalary = smicMinimumSalary({
    smicHourly,
    monthlyHours: employee.monthlyHours,
    birthDate: employee.birthDate,
    referenceDate,
  });
  if (employee.baseSalary >= minimumSalary) return null;
  return { minimumSalary, smicHourly: cents(smicHourly), referenceDate };
}

const PARIS_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** The calendar date of `now` in Europe/Paris, as `YYYY-MM-DD`. */
export function parisDate(now: Date): string {
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    PARIS_DATE.formatToParts(now).find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/**
 * The date the SMIC is read at: the later of the hire date and today in Europe/Paris, but no
 * later than an exit date already past.
 */
export function smicReferenceDate(
  employee: { hireDate: string; exitDate: string | null },
  now: Date,
): string {
  const today = parisDate(now);
  const date = employee.hireDate > today ? employee.hireDate : today;
  return employee.exitDate !== null && employee.exitDate < date ? employee.exitDate : date;
}
