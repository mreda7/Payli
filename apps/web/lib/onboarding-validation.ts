/**
 * Client-side validation of the company onboarding (M1-US1), with the same `CompanyInputSchema`
 * as `PUT /company`. Pure functions, tested in `onboarding-validation.test.ts`.
 */
import {
  CompanyInputSchema,
  rateFromPercent,
  rateToPercent,
  type Rate,
  type OnboardingField,
  type OnboardingFormValues,
  type ParsedCompanyInput,
} from '@payli/contracts';

import { companyErrorKey, type CompanyErrorKey } from './company-errors';

export type OnboardingFormStep = 'identity' | 'address' | 'payroll';

/** Fields of each form step, in display order. */
export const STEP_FIELDS: Record<OnboardingFormStep, readonly OnboardingField[]> = {
  identity: ['legalName', 'siret', 'apeCode'],
  address: ['addressLine1', 'addressLine2', 'postalCode', 'city'],
  payroll: ['idcc', 'atMpRate', 'firstPayrollDate'],
};

export function stepOfField(field: OnboardingField): OnboardingFormStep {
  if (STEP_FIELDS.identity.includes(field)) return 'identity';
  return STEP_FIELDS.address.includes(field) ? 'address' : 'payroll';
}

/** A percentage as typed in the form: up to 3 digits, then up to 4 decimals after `,` or `.`. */
const TYPED_PERCENT_PATTERN = /^\d{1,3}(?:[.,]\d{1,4})?$/;

/**
 * A percentage as typed (`1,30`, `1.3 %`) as a `Rate` in millionths (`13000`). Null when it is
 * not a positive number with at most 4 decimals.
 */
export function parsePercent(text: string): Rate | null {
  // Only one trailing `%` is allowed: `1%3` is not read as 13 %.
  const compact = text.replace(/\s/g, '').replace(/%$/, '');
  return TYPED_PERCENT_PATTERN.test(compact) ? rateFromPercent(compact.replace(',', '.')) : null;
}

/** `13000` → `1,30 %`: at least 2 decimals, a non-breaking space before `%`. */
export function formatPercent(rate: Rate): string {
  // `rateToPercent` writes 4 decimals (`1.3000`): the last two go when they are zeros.
  const percent = rateToPercent(rate)
    .replace(/0{1,2}$/, '')
    .replace('.', ',');
  return `${percent}\u00a0%`;
}

export type OnboardingErrors = Partial<Record<OnboardingField, CompanyErrorKey>>;

export interface OnboardingValidation {
  /** The body of `PUT /company`, or null while a field is invalid. */
  input: ParsedCompanyInput | null;
  /** First error of each invalid field. */
  errors: OnboardingErrors;
}

/** An empty required field is left out, so that it reports `required`, not a format error. */
function required(value: string): string | undefined {
  return value.trim() === '' ? undefined : value;
}

function optional(value: string): string | null {
  return value.trim() === '' ? null : value;
}

export function validateOnboarding(values: OnboardingFormValues): OnboardingValidation {
  const atMpRate = parsePercent(values.atMpRate);
  const result = CompanyInputSchema.safeParse({
    legalName: required(values.legalName),
    siret: required(values.siret),
    apeCode: required(values.apeCode),
    addressLine1: required(values.addressLine1),
    addressLine2: optional(values.addressLine2),
    postalCode: required(values.postalCode),
    city: required(values.city),
    idcc: optional(values.idcc),
    atMpRate: atMpRate ?? undefined,
    firstPayrollDate: required(values.firstPayrollDate),
  });

  const errors: OnboardingErrors = {};
  for (const issue of result.error?.issues ?? []) {
    const field = String(issue.path[0]) as OnboardingField;
    errors[field] ??= companyErrorKey(field, issue.code) ?? 'invalid';
  }
  // A rate that is not a number was left out above: it is a format error, not a missing value.
  if (values.atMpRate.trim() !== '' && atMpRate === null) errors.atMpRate = 'atMpRateFormat';

  const isValid = result.success && Object.keys(errors).length === 0;
  return { input: isValid ? result.data : null, errors };
}

/** Errors of `fields` only, in the order of `fields`. */
export function pickErrors(
  errors: OnboardingErrors,
  fields: readonly OnboardingField[],
): OnboardingErrors {
  return Object.fromEntries(
    fields.flatMap((field) => (errors[field] ? [[field, errors[field]]] : [])),
  );
}
