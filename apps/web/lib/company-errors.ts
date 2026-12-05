/**
 * Errors of the company form (M1-US1). Built on `describeError`: each issue of the
 * `CompanyInput` contract gets a French message from its `<field>.<Zod code>`; the generic
 * message stays for anything else.
 */
import { z } from 'zod';

import { ApiClientError } from './api';
import { describeError, type ErrorTranslator } from './errors';

export type CompanyErrorKey =
  | 'required'
  | 'siretFormat'
  | 'siretChecksum'
  | 'apeCodeFormat'
  | 'idccFormat'
  | 'postalCodeFormat'
  | 'atMpRateRange'
  | 'atMpRateFormat'
  | 'siretTaken'
  | 'invalid'
  | 'headcountInvalid'
  | 'firstPayrollDateInvalid'
  | 'firstPayrollDateNotMonthStart';

/** Translator of the `company.errors` namespace. */
export type CompanyErrorTranslator = (key: CompanyErrorKey) => string;

export interface CompanyFormError {
  /** Global message, only when no field carries the error. */
  message?: string;
  fields: Record<string, string>;
}

const REQUIRED_FIELDS = [
  'legalName',
  'siret',
  'apeCode',
  'addressLine1',
  'postalCode',
  'city',
  'atMpRate',
  'firstPayrollDate',
] as const;

/** Messages by `<field>.<Zod code>`, matching the rules of `CompanyInputSchema`. */
const FIELD_MESSAGES: Partial<Record<string, CompanyErrorKey>> = {
  ...Object.fromEntries(
    REQUIRED_FIELDS.map((field) => [`${field}.invalid_type`, 'required' as const]),
  ),
  'legalName.too_small': 'required',
  'addressLine1.too_small': 'required',
  'city.too_small': 'required',
  'siret.invalid_format': 'siretFormat',
  'siret.custom': 'siretChecksum',
  'apeCode.invalid_format': 'apeCodeFormat',
  'idcc.invalid_format': 'idccFormat',
  'postalCode.invalid_format': 'postalCodeFormat',
  'atMpRate.too_small': 'atMpRateRange',
  'atMpRate.too_big': 'atMpRateRange',
  'headcountOverride.too_small': 'headcountInvalid',
  'headcountOverride.too_big': 'headcountInvalid',
  'headcountOverride.invalid_type': 'headcountInvalid',
  'firstPayrollDate.invalid_format': 'firstPayrollDateInvalid',
  'firstPayrollDate.custom': 'firstPayrollDateNotMonthStart',
};

/** Message key of a `CompanyInputSchema` issue, from its field and Zod code. */
export function companyErrorKey(field: string, code: string): CompanyErrorKey | undefined {
  return FIELD_MESSAGES[`${field}.${code}`];
}

const IssuesSchema = z.array(
  z.object({ path: z.array(z.union([z.string(), z.number()])), code: z.string() }),
);

export function describeCompanyError(
  error: unknown,
  tErrors: ErrorTranslator,
  tCompany: CompanyErrorTranslator,
): CompanyFormError {
  const { message, fields } = describeError(error, tErrors);
  if (!(error instanceof ApiClientError)) return { message, fields };

  const issues = IssuesSchema.safeParse(error.details);
  if (error.code === 'VALIDATION_ERROR' && issues.success) {
    // Like describeError, the first issue of a field is the one shown.
    const seen = new Set<string>();
    for (const issue of issues.data) {
      const key = issue.path.join('.');
      if (seen.has(key)) continue;
      seen.add(key);
      const specific = companyErrorKey(key, issue.code);
      if (specific) fields[key] = tCompany(specific);
    }
  }
  // An issue on the whole body (`path: []`) is stored under "" and matches no input.
  const hasFieldError = Object.keys(fields).some((key) => key !== '');
  return hasFieldError ? { fields } : { message, fields };
}

/** A `PUT /company` 409 on the SIRET: it belongs to another company on Payli. */
export function isSiretConflict(error: unknown): boolean {
  if (!(error instanceof ApiClientError) || error.status !== 409) return false;
  return z.object({ field: z.literal('siret') }).safeParse(error.details).success;
}
