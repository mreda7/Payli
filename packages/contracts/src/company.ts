/**
 * Company contracts (M1-US1): the legal data of the tenant, filled at onboarding and read back
 * by `GET /company`, written by `PUT /company`.
 *
 * Language-neutral like the rest of the API: each rule fails with its own Zod code on its own
 * field, so the web picks a French message from `<field>.<code>` (see
 * `apps/web/lib/company-errors.ts`). `message` is an English fallback, never shown.
 *
 * | Field               | Rule                                   | Zod code                    |
 * |---------------------|----------------------------------------|-----------------------------|
 * | `siret`             | 14 digits (spaces ignored)             | `invalid_format`            |
 * | `siret`             | Luhn key (La Poste rule, see below)    | `custom`                    |
 * | `apeCode`           | `NNNNL` (case ignored)                 | `invalid_format`            |
 * | `idcc`              | 4 digits, optional                     | `invalid_format`            |
 * | `postalCode`        | 5 digits                               | `invalid_format`            |
 * | `atMpRate`          | 0 % to 100 %                           | `too_small` / `too_big`     |
 * | `firstPayrollDate`  | YYYY-MM-DD, first day of a month       | `invalid_format` / `custom` |
 */
import { z } from 'zod';

import { CompanyLegalNameSchema } from './auth.ts';
import { RATE_SCALE, RateSchema } from './money.ts';

/** SIREN of La Poste: its establishments do not follow the Luhn key (see `isValidSiret`). */
export const LA_POSTE_SIREN = '356000000';

const SIRET_PATTERN = /^\d{14}$/;
const APE_CODE_PATTERN = /^\d{4}[A-Z]$/;
const IDCC_PATTERN = /^\d{4}$/;
const POSTAL_CODE_PATTERN = /^\d{5}$/;

/** Luhn checksum of a string of digits: valid when the weighted sum is a multiple of 10. */
export function hasValidLuhnKey(digits: string): boolean {
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    // Doubles every second digit, starting from the rightmost one's left neighbour.
    const fromRight = digits.length - 1 - index;
    let digit = Number(digits[index]);
    if (fromRight % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/**
 * Whether a 14-digit SIRET has a valid key. INSEE gives the establishments of La Poste
 * (SIREN 356 000 000) numbers whose digits add up to a multiple of 5 instead of a Luhn key;
 * its head office, 356 000 000 00048, has a Luhn key. Either rule is accepted for La Poste.
 */
export function isValidSiret(siret: string): boolean {
  if (!SIRET_PATTERN.test(siret)) return false;
  if (hasValidLuhnKey(siret)) return true;
  if (!siret.startsWith(LA_POSTE_SIREN)) return false;
  let digitSum = 0;
  for (const digit of siret) digitSum += Number(digit);
  return digitSum % 5 === 0;
}

/** SIRET as typed or pasted (`732 829 320 00074`), stored as 14 digits. */
export const SiretSchema = z
  .string()
  .overwrite((value) => value.replace(/\s/g, ''))
  .regex(SIRET_PATTERN, { error: 'SIRET must have 14 digits' })
  // The key is only judged on 14 digits: a short SIRET reports its format alone.
  .refine((value) => !SIRET_PATTERN.test(value) || isValidSiret(value), {
    error: 'SIRET key is invalid',
  });

/** Activity code (code APE / NAF), such as `6201Z`; lowercase is accepted and uppercased. */
export const ApeCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(APE_CODE_PATTERN, { error: 'APE code must look like 6201Z' });

/** Collective agreement number (IDCC), 4 digits such as `0843`. */
export const IdccSchema = z
  .string()
  .trim()
  .regex(IDCC_PATTERN, { error: 'IDCC must have 4 digits' });

export const PostalCodeSchema = z
  .string()
  .trim()
  .regex(POSTAL_CODE_PATTERN, { error: 'Postal code must have 5 digits' });

/** Work accident rate (taux AT/MP), a `Rate` in millionths between 0 % and 100 %. */
export const AtMpRateSchema = z.int().min(0).max(RATE_SCALE).brand<'Rate'>();

/** First month paid with Payli, as the first day of that month (`2027-01-01`). */
export const FirstPayrollDateSchema = z.iso
  .date()
  .refine((value) => value.endsWith('-01'), { error: 'Must be the first day of a month' });

const AddressLineSchema = z.string().trim().min(1).max(200);
const CitySchema = z.string().trim().min(1).max(100);

/** `PUT /company`: every legal field, all required except the second address line and IDCC. */
export const CompanyInputSchema = z.object({
  legalName: CompanyLegalNameSchema,
  siret: SiretSchema,
  apeCode: ApeCodeSchema,
  addressLine1: AddressLineSchema,
  addressLine2: AddressLineSchema.nullable().default(null),
  postalCode: PostalCodeSchema,
  city: CitySchema,
  /** Null when no collective agreement applies. */
  idcc: IdccSchema.nullable().default(null),
  atMpRate: AtMpRateSchema,
  /** Headcount set by hand; null to compute it from the employees. */
  headcountOverride: z.int().min(0).max(1_000_000).nullable().default(null),
  firstPayrollDate: FirstPayrollDateSchema,
});
/** What the client sends: optional fields may be left out. */
export type CompanyInput = z.input<typeof CompanyInputSchema>;
/** What the API gets after parsing: normalized, defaults applied. */
export type ParsedCompanyInput = z.output<typeof CompanyInputSchema>;

/**
 * `GET /company` and the `PUT /company` response. Sign-up creates an empty company, so every
 * legal field, the legal name included, is null until onboarding.
 */
export const CompanySchema = z.object({
  id: z.uuid(),
  legalName: z.string().nullable(),
  siret: z.string().nullable(),
  apeCode: z.string().nullable(),
  addressLine1: z.string().nullable(),
  addressLine2: z.string().nullable(),
  postalCode: z.string().nullable(),
  city: z.string().nullable(),
  idcc: z.string().nullable(),
  atMpRate: RateSchema.nullable(),
  headcountOverride: z.int().nullable(),
  /** Headcount in use: the override when set, otherwise computed from the employees. */
  headcount: z.int().min(0),
  firstPayrollDate: z.iso.date().nullable(),
  /** True once every required legal field is filled: payroll can start. */
  onboardingComplete: z.boolean(),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type Company = z.infer<typeof CompanySchema>;
