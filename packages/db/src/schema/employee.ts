/**
 * The employees of a company (M2-US1). Archiving sets `archived_at` (soft delete): an employee
 * is never deleted, since past payslips refer to it.
 *
 * The CHECK constraints only guard formats and ranges; the NIR control key and the minimum wage
 * (SMIC) rule are checked by the contract and the API.
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  date,
  index,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

import { companies } from './company.ts';

export const employeeStatus = pgEnum('employee_status', ['cadre', 'non_cadre']);
export const contractType = pgEnum('contract_type', ['CDI', 'CDD']);

export const employees = pgTable(
  'employees',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'restrict' }),
    lastName: text().notNull(),
    firstName: text().notNull(),
    /** Social security number (NIR), 15 characters, Corsica as 2A / 2B. Never logged. */
    nir: text().notNull(),
    birthDate: date({ mode: 'string' }).notNull(),
    addressLine1: text().notNull(),
    addressLine2: text(),
    postalCode: text().notNull(),
    city: text().notNull(),
    /** Job title (emploi). */
    jobTitle: text().notNull(),
    /** Position in the collective agreement; null when the company has none. */
    classification: text(),
    status: employeeStatus().notNull(),
    contractType: contractType().notNull(),
    hireDate: date({ mode: 'string' }).notNull(),
    /** Null while the employee is still under contract. */
    exitDate: date({ mode: 'string' }),
    /** Monthly working hours. A string: numeric is exact. */
    monthlyHours: numeric({ precision: 6, scale: 2 }).default('151.67').notNull(),
    /** Gross monthly base salary, in cents (`Cents`). */
    baseSalaryCents: bigint({ mode: 'number' }).notNull(),
    /** Withholding tax rate (taux PAS) as a percentage, same scale as `Rate`; null means the neutral rate. */
    pasRate: numeric({ precision: 7, scale: 4 }),
    archivedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index('employees_company_id_idx').on(table.companyId),
    // One active employee per NIR in a company; an archived one can be hired again.
    uniqueIndex('employees_company_id_nir_active_unique')
      .on(table.companyId, table.nir)
      .where(sql`${table.archivedAt} is null`),
    check('employees_last_name_not_blank', sql`${table.lastName} ~ '[^[:space:]]'`),
    check('employees_first_name_not_blank', sql`${table.firstName} ~ '[^[:space:]]'`),
    check('employees_nir_format', sql`${table.nir} ~ '^[0-9]{5}(2A|2B|[0-9]{2})[0-9]{8}$'`),
    check('employees_exit_after_hire', sql`${table.exitDate} >= ${table.hireDate}`),
    // numeric accepts NaN, which Postgres sorts above every number.
    check(
      'employees_monthly_hours_positive',
      sql`${table.monthlyHours} > 0 and ${table.monthlyHours} <> 'NaN'`,
    ),
    // Up to Number.MAX_SAFE_INTEGER: bigint mode 'number' would round anything larger.
    check(
      'employees_base_salary_range',
      sql`${table.baseSalaryCents} between 0 and 9007199254740991`,
    ),
    check('employees_pas_rate_range', sql`${table.pasRate} between 0 and 100`),
  ],
);
