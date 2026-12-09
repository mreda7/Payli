/**
 * Employee contracts (M2-US1): `POST /employees`, `PUT /employees/:id`, the employee file read
 * back by `GET /employees/:id`, and the paged list of `GET /employees`.
 *
 * Language-neutral like the rest of the API: each rule fails with its own Zod code on its own
 * field, so the web picks a French message from `<field>.<code>`. Cross-field rules are attached
 * to the field they judge. `message` is an English fallback, never shown, and never repeats the
 * value typed: a NIR must not reach a log or an error.
 *
 * | Field          | Rule                                            | Zod code                  |
 * |----------------|-------------------------------------------------|---------------------------|
 * | `nir`          | 15 characters, Corsica as 2A / 2B               | `invalid_format`          |
 * | `nir`          | Control key: 97 − (first 13 digits mod 97)      | `custom`                  |
 * | `birthDate`    | On or after 1900-01-01                          | `too_small`               |
 * | `birthDate`    | At least 14 years old on the hire date          | `custom`                  |
 * | `exitDate`     | On or after the hire date                       | `custom`                  |
 * | `monthlyHours` | 0.01 h to 227.50 h, in hundredths of an hour    | `too_small` / `too_big`   |
 * | `pasRate`      | 0 % to 100 %, or null for the neutral rate      | `too_small` / `too_big`   |
 *
 * No rule ties a CDD to an exit date: a fixed-term contract may have no set end.
 */
import { z } from 'zod';

import { PostalCodeSchema } from './company.ts';
import { CentsSchema, RATE_SCALE, RateSchema } from './money.ts';

/** Format of the database constraint `employees_nir_format`. */
const NIR_PATTERN = /^[0-9]{5}(2A|2B|[0-9]{2})[0-9]{8}$/;

/**
 * Whether a normalized NIR (15 characters, no spaces, uppercase) has a valid control key.
 * The key is 97 − (n mod 97), n being the first 13 characters read as a number, with the
 * Corsican departments 2A read as 19 and 2B as 18.
 */
export function isValidNir(nir: string): boolean {
  if (!NIR_PATTERN.test(nir)) return false;
  const body = nir.slice(0, 13).replace('2A', '19').replace('2B', '18');
  // 13 digits stay below Number.MAX_SAFE_INTEGER: the modulo is exact.
  return 97 - (Number(body) % 97) === Number(nir.slice(13));
}

/** Social security number (NIR) as typed (`1 85 05 2a 006 084 35`), stored as 15 characters. */
export const NirSchema = z
  .string()
  .overwrite((value) => value.replace(/\s/g, '').toUpperCase())
  .regex(NIR_PATTERN, { error: 'NIR must have 15 characters' })
  // The key is only judged on a well-formed NIR: a short one reports its format alone.
  .refine((value) => !NIR_PATTERN.test(value) || isValidNir(value), {
    error: 'NIR key is invalid',
  });

/** 151.67 h, the legal full-time month, in hundredths of an hour. */
export const DEFAULT_MONTHLY_HOURS = 15_167;
/** 227.50 h: 151.67 h × 1.5 rounded down to the hundredth, a guard against typing errors. */
export const MAX_MONTHLY_HOURS = 22_750;

/** Monthly working hours, an integer in hundredths of an hour: 151.67 h = 15_167. */
export const MonthlyHoursSchema = z.int().min(1).max(MAX_MONTHLY_HOURS);

/** Withholding tax rate (taux PAS), a `Rate` in millionths from 0 % to 100 %. */
export const PasRateSchema = RateSchema.min(0).max(RATE_SCALE);

/** A non-negative amount in cents. */
const AmountSchema = CentsSchema.min(0);

export const EmployeeStatusSchema = z.enum(['cadre', 'non_cadre']);
export type EmployeeStatus = z.infer<typeof EmployeeStatusSchema>;

export const ContractTypeSchema = z.enum(['CDI', 'CDD']);
export type ContractType = z.infer<typeof ContractTypeSchema>;

const MIN_BIRTH_DATE = '1900-01-01';
const MIN_AGE_AT_HIRE = 14;

const NameSchema = z.string().trim().min(1).max(100);
/** Optional text: trimmed, and an empty string means no value. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .default(null)
    .transform((value) => (value === '' ? null : value));

const BirthDateSchema = z.iso.date().superRefine((value, ctx) => {
  // ISO dates compare as strings.
  if (value < MIN_BIRTH_DATE) {
    ctx.addIssue({
      code: 'too_small',
      origin: 'date',
      minimum: Date.UTC(1900, 0, 1),
      inclusive: true,
      input: value,
      message: 'Birth date must be on or after 1900-01-01',
    });
  }
});

/** The date someone turns `years` old; a 29 February birth falls on 1 March in a common year. */
function anniversary(birthDate: string, years: number): string {
  return `${String(Number(birthDate.slice(0, 4)) + years)}${birthDate.slice(4)}`;
}

const EmployeeFieldsSchema = z.object({
  lastName: NameSchema,
  firstName: NameSchema,
  nir: NirSchema,
  birthDate: BirthDateSchema,
  addressLine1: z.string().trim().min(1).max(200),
  addressLine2: optionalText(200),
  postalCode: PostalCodeSchema,
  city: NameSchema,
  jobTitle: NameSchema,
  /** Position in the collective agreement; null when the company has none. */
  classification: optionalText(100),
  status: EmployeeStatusSchema,
  contractType: ContractTypeSchema,
  hireDate: z.iso.date(),
  /** Null while the employee is still under contract. */
  exitDate: z.iso.date().nullable().default(null),
  monthlyHours: MonthlyHoursSchema.default(DEFAULT_MONTHLY_HOURS),
  /** Gross monthly base salary (`Cents`). The SMIC rule is checked by the API. */
  baseSalary: AmountSchema,
  /** Null means the neutral rate. */
  pasRate: PasRateSchema.nullable().default(null),
});

/**
 * Runs a cross-field rule only on an object (an issue at the root means the input is not one)
 * whose fields it reads are valid on their own.
 */
function fieldsValid(...fields: string[]) {
  return (payload: { issues: readonly { path?: readonly PropertyKey[] }[] }) =>
    payload.issues.every((issue) => {
      const field = issue.path?.[0];
      return field !== undefined && !fields.includes(String(field));
    });
}

/** `POST /employees` and `PUT /employees/:id`. */
export const EmployeeInputSchema = EmployeeFieldsSchema.refine(
  (employee) => employee.exitDate === null || employee.exitDate >= employee.hireDate,
  {
    error: 'Exit date must be on or after the hire date',
    path: ['exitDate'],
    when: fieldsValid('hireDate', 'exitDate'),
  },
).refine((employee) => employee.hireDate >= anniversary(employee.birthDate, MIN_AGE_AT_HIRE), {
  error: `Employee must be at least ${String(MIN_AGE_AT_HIRE)} on the hire date`,
  path: ['birthDate'],
  when: fieldsValid('birthDate', 'hireDate'),
});
/** What the client sends: optional fields may be left out. */
export type EmployeeInput = z.input<typeof EmployeeInputSchema>;
/** What the API gets after parsing: normalized, defaults applied. */
export type ParsedEmployeeInput = z.output<typeof EmployeeInputSchema>;

const TimestampSchema = z.iso.datetime({ offset: true });

/** The employee file: `GET /employees/:id` and the response of a write. */
export const EmployeeSchema = EmployeeFieldsSchema.extend({
  id: z.uuid(),
  archivedAt: TimestampSchema.nullable(),
  createdAt: TimestampSchema,
  updatedAt: TimestampSchema,
});
export type Employee = z.infer<typeof EmployeeSchema>;

/** A row of `GET /employees`: the NIR only ever appears masked. */
export const EmployeeListItemSchema = z.object({
  id: z.uuid(),
  lastName: z.string(),
  firstName: z.string(),
  jobTitle: z.string(),
  status: EmployeeStatusSchema,
  contractType: ContractTypeSchema,
  hireDate: z.iso.date(),
  exitDate: z.iso.date().nullable(),
  // A full NIR has 13 digits or more: refusing more than 7 keeps one from slipping through.
  maskedNir: z.string().refine((value) => (value.match(/\d/g) ?? []).length <= 7, {
    error: 'Masked NIR must not carry the full number',
  }),
  archivedAt: TimestampSchema.nullable(),
});
export type EmployeeListItem = z.infer<typeof EmployeeListItemSchema>;

export const EMPLOYEE_PAGE_SIZE = 20;

/** Query string of `GET /employees`. */
export const EmployeeListQuerySchema = z.object({
  /** Search on the names; an empty search is no search. */
  q: z
    .string()
    .trim()
    .max(100)
    .transform((value) => (value === '' ? undefined : value))
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  // Read explicitly: z.coerce.boolean would read 'false' as true.
  archived: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export type EmployeeListQuery = z.infer<typeof EmployeeListQuerySchema>;

export const EmployeeListResponseSchema = z.object({
  items: z.array(EmployeeListItemSchema),
  page: z.int().min(1),
  pageSize: z.literal(EMPLOYEE_PAGE_SIZE),
  total: z.int().min(0),
});
export type EmployeeListResponse = z.infer<typeof EmployeeListResponseSchema>;

export const EmployeeIdParamSchema = z.object({ id: z.uuid() });

/** `details` of a `422 SALARY_BELOW_SMIC`: the minimum the base salary must reach. */
export const SalaryBelowSmicDetailsSchema = z.object({
  /** SMIC monthly salary for the employee's hours (`Cents`). */
  minimumSalary: AmountSchema,
  /** Hourly SMIC in effect (`Cents`). */
  smicHourly: AmountSchema,
  /** Date the SMIC was read at. */
  referenceDate: z.iso.date(),
});
export type SalaryBelowSmicDetails = z.infer<typeof SalaryBelowSmicDetailsSchema>;
