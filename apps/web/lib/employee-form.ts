/**
 * Employee form (M2-US1-T6): typed text read into the `EmployeeInput` contract, and API errors
 * turned into French messages under their field. Pure functions, tested in
 * `employee-form.test.ts`. No amount is computed here: digits are only moved around.
 */
import {
  DEFAULT_MONTHLY_HOURS,
  EmployeeInputSchema,
  SalaryBelowSmicDetailsSchema,
  rateToPercent,
  type Cents,
  type ContractType,
  type Employee,
  type EmployeeInput,
  type EmployeeStatus,
  type ParsedEmployeeInput,
} from '@payli/contracts';
import { z } from 'zod';

import { ApiClientError } from './api';
import { validationError } from './auth-errors';
import { describeError, type ErrorTranslator } from './errors';
import { formatCents } from './format';
import { parsePercent } from './onboarding-validation';

/** The form as typed: every field is text, a radio not yet chosen is empty. */
export interface EmployeeFormValues {
  lastName: string;
  firstName: string;
  nir: string;
  birthDate: string;
  addressLine1: string;
  addressLine2: string;
  postalCode: string;
  city: string;
  jobTitle: string;
  classification: string;
  status: EmployeeStatus | '';
  contractType: ContractType | '';
  hireDate: string;
  exitDate: string;
  monthlyHours: string;
  baseSalary: string;
  pasRate: string;
}

export type EmployeeField = keyof EmployeeFormValues;

/** Hundredths as typed text: `189735` → `1897,35`; `,00` dropped when `trimZeros`. */
function hundredthsText(value: number, trimZeros = false): string {
  const digits = String(value).padStart(3, '0');
  const decimals = digits.slice(-2);
  const units = digits.slice(0, -2);
  return trimZeros && decimals === '00' ? units : `${units},${decimals}`;
}

export const EMPTY_EMPLOYEE_VALUES: EmployeeFormValues = {
  lastName: '',
  firstName: '',
  nir: '',
  birthDate: '',
  addressLine1: '',
  addressLine2: '',
  postalCode: '',
  city: '',
  jobTitle: '',
  classification: '',
  status: '',
  contractType: '',
  hireDate: '',
  exitDate: '',
  // The legal full-time month of the contract, as typed: `151,67`.
  monthlyHours: hundredthsText(DEFAULT_MONTHLY_HOURS, true),
  baseSalary: '',
  pasRate: '',
};

/** Fields in display order: the first invalid one takes the focus. */
export const EMPLOYEE_FIELDS = Object.keys(EMPTY_EMPLOYEE_VALUES) as EmployeeField[];

/** Euros as typed, without spaces or `€`: up to 2 decimals after `,` or `.`. */
const TYPED_EUROS_PATTERN = /^(\d{1,10})(?:[.,](\d{1,2}))?$/;
/** Hours as typed: up to 2 decimals after `,` or `.`. */
const TYPED_HOURS_PATTERN = /^(\d{1,3})(?:[.,](\d{1,2}))?$/;

/** Units and up to 2 decimals as an integer in hundredths, by writing the digits side by side. */
function hundredths(match: RegExpExecArray | null): number | null {
  if (!match) return null;
  const [, units = '0', decimals = ''] = match;
  return Number(`${units}${decimals.padEnd(2, '0')}`);
}

/** `1 897,35 €` → `189735` cents. Null when it is not a non-negative amount in euros. */
export function parseEuros(text: string): Cents | null {
  // `\s` covers the no-break and narrow no-break spaces of a pasted `1 897,35 €`.
  const compact = text.replace(/\s/g, '').replace(/€$/, '');
  return hundredths(TYPED_EUROS_PATTERN.exec(compact)) as Cents | null;
}

/** `151,67` → `15167` hundredths of an hour. Null when it is not a number with 2 decimals. */
export function parseHours(text: string): number | null {
  return hundredths(TYPED_HOURS_PATTERN.exec(text.trim()));
}

/** An empty required field is left out, so that it reports `required`, not a format error. */
function required(value: string): string | undefined {
  return value.trim() === '' ? undefined : value;
}

function optional(value: string): string | null {
  return value.trim() === '' ? null : value;
}

/**
 * The body fed to `EmployeeInputSchema`. An unreadable amount is passed as typed, so that the
 * schema reports it on its own field (`invalid_type`).
 */
export function toEmployeeInput(values: EmployeeFormValues): {
  [Field in keyof EmployeeInput]-?: unknown;
} {
  const amount = (text: string, parse: (text: string) => unknown, blank: unknown) =>
    text.trim() === '' ? blank : (parse(text) ?? text);
  return {
    lastName: required(values.lastName),
    firstName: required(values.firstName),
    nir: required(values.nir),
    birthDate: required(values.birthDate),
    addressLine1: required(values.addressLine1),
    addressLine2: optional(values.addressLine2),
    postalCode: required(values.postalCode),
    city: required(values.city),
    jobTitle: required(values.jobTitle),
    classification: optional(values.classification),
    status: required(values.status),
    contractType: required(values.contractType),
    hireDate: required(values.hireDate),
    exitDate: optional(values.exitDate),
    // Blank hours take the legal month (schema default); a blank PAS rate is the neutral rate.
    monthlyHours: amount(values.monthlyHours, parseHours, undefined),
    baseSalary: amount(values.baseSalary, parseEuros, undefined),
    pasRate: amount(values.pasRate, parsePercent, null),
  };
}

export type EmployeeFormValidation =
  { ok: true; input: ParsedEmployeeInput } | { ok: false; error: ApiClientError };

/** Client-side check with the same contract as the API, errors shaped like the API's. */
export function validateEmployeeForm(values: EmployeeFormValues): EmployeeFormValidation {
  const result = EmployeeInputSchema.safeParse(toEmployeeInput(values));
  return result.success
    ? { ok: true, input: result.data }
    : { ok: false, error: validationError(result.error) };
}

export type EmployeeErrorKey =
  | 'required'
  | 'tooLong'
  | 'nirFormat'
  | 'nirKey'
  | 'dateInvalid'
  | 'birthDateTooOld'
  | 'tooYoung'
  | 'exitBeforeHire'
  | 'postalCodeFormat'
  | 'salaryInvalid'
  | 'hoursInvalid'
  | 'pasRateInvalid'
  | 'salaryBelowSmic';

/** Translator of the `employees.form.errors` namespace. */
export type EmployeeErrorTranslator = (
  key: EmployeeErrorKey,
  values?: Record<string, string>,
) => string;

export interface EmployeeFormError {
  /** Global message, only when no field carries the error. */
  message?: string;
  /** Message by field path; the form's fields are named. */
  fields: Record<string, string> & Partial<Record<EmployeeField, string>>;
}

const TEXT_FIELDS = ['lastName', 'firstName', 'addressLine1', 'city', 'jobTitle'] as const;
const DATE_FIELDS = ['birthDate', 'hireDate', 'exitDate'] as const;

/** Messages by `<field>.<Zod code>`, matching the rules of `EmployeeInputSchema`. */
const FIELD_MESSAGES: Partial<Record<string, EmployeeErrorKey>> = {
  ...Object.fromEntries(
    TEXT_FIELDS.flatMap((field) => [
      [`${field}.invalid_type`, 'required'],
      [`${field}.too_small`, 'required'],
      [`${field}.too_big`, 'tooLong'],
    ]),
  ),
  ...Object.fromEntries(
    DATE_FIELDS.flatMap((field) => [
      [`${field}.invalid_type`, 'required'],
      [`${field}.invalid_format`, 'dateInvalid'],
    ]),
  ),
  'addressLine2.too_big': 'tooLong',
  'classification.too_big': 'tooLong',
  'nir.invalid_type': 'required',
  'nir.invalid_format': 'nirFormat',
  'nir.custom': 'nirKey',
  'birthDate.too_small': 'birthDateTooOld',
  'birthDate.custom': 'tooYoung',
  'exitDate.custom': 'exitBeforeHire',
  'postalCode.invalid_type': 'required',
  'postalCode.invalid_format': 'postalCodeFormat',
  'status.invalid_type': 'required',
  'status.invalid_value': 'required',
  'contractType.invalid_type': 'required',
  'contractType.invalid_value': 'required',
  'baseSalary.invalid_type': 'salaryInvalid',
  'baseSalary.too_small': 'salaryInvalid',
  'monthlyHours.invalid_type': 'hoursInvalid',
  'monthlyHours.too_small': 'hoursInvalid',
  'monthlyHours.too_big': 'hoursInvalid',
  'pasRate.invalid_type': 'pasRateInvalid',
  'pasRate.too_small': 'pasRateInvalid',
  'pasRate.too_big': 'pasRateInvalid',
};

const IssuesSchema = z.array(
  z.object({ path: z.array(z.union([z.string(), z.number()])), code: z.string() }),
);

export function describeEmployeeError(
  error: unknown,
  tErrors: ErrorTranslator,
  tEmployee: EmployeeErrorTranslator,
  locale: string,
): EmployeeFormError {
  const { message, fields } = describeError(error, tErrors);
  if (!(error instanceof ApiClientError)) return { message, fields };

  if (error.code === 'SALARY_BELOW_SMIC') {
    const details = SalaryBelowSmicDetailsSchema.safeParse(error.details);
    return {
      fields: {
        baseSalary: details.success
          ? tEmployee('salaryBelowSmic', {
              minimum: formatCents(details.data.minimumSalary, locale),
            })
          : message,
      },
    };
  }
  if (error.code === 'EMPLOYEE_NIR_TAKEN') return { fields: { nir: message } };

  const issues = IssuesSchema.safeParse(error.details);
  if (error.code === 'VALIDATION_ERROR' && issues.success) {
    // Like describeError, the first issue of a field is the one shown.
    const seen = new Set<string>();
    for (const issue of issues.data) {
      const key = issue.path.join('.');
      if (seen.has(key)) continue;
      seen.add(key);
      const specific = FIELD_MESSAGES[`${key}.${issue.code}`];
      if (specific) fields[key] = tEmployee(specific);
    }
  }
  // An issue on the whole body (`path: []`) is stored under "" and matches no input.
  const hasFieldError = Object.keys(fields).some((key) => key !== '');
  return hasFieldError ? { fields } : { message, fields };
}

/** An employee file written back as the text the form shows, read again unchanged. */
export function employeeFormValues(employee: Employee): EmployeeFormValues {
  return {
    lastName: employee.lastName,
    firstName: employee.firstName,
    nir: employee.nir,
    birthDate: employee.birthDate,
    addressLine1: employee.addressLine1,
    addressLine2: employee.addressLine2 ?? '',
    postalCode: employee.postalCode,
    city: employee.city,
    jobTitle: employee.jobTitle,
    classification: employee.classification ?? '',
    status: employee.status,
    contractType: employee.contractType,
    hireDate: employee.hireDate,
    exitDate: employee.exitDate ?? '',
    monthlyHours: hundredthsText(employee.monthlyHours, true),
    baseSalary: hundredthsText(employee.baseSalary),
    // `rateToPercent` writes 4 decimals (`7.5000`): trailing zeros go, then a bare `.`.
    pasRate:
      employee.pasRate === null
        ? ''
        : rateToPercent(employee.pasRate)
            .replace(/\.?0+$/, '')
            .replace('.', ','),
  };
}
