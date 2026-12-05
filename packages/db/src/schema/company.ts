/**
 * The tenant: every user belongs to exactly one company (MVP), and every business table
 * carries a `company_id`.
 *
 * Sign-up creates an empty company, then the user, so `users.company_id` is never null. The
 * legal fields, the legal name included, are filled at onboarding (M1-US1): they stay nullable
 * here, and `PUT /company` requires them all. The CHECK constraints only guard their
 * format; the SIRET Luhn key is checked by the contract.
 */
import { sql } from 'drizzle-orm';
import { check, date, integer, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const companies = pgTable(
  'companies',
  {
    id: uuid().defaultRandom().primaryKey(),
    /** Legal name (raison sociale); null until onboarding. */
    legalName: text(),
    /** 14 digits. */
    siret: text().unique(),
    /** Activity code (code APE / NAF), such as 6201Z. */
    apeCode: text(),
    addressLine1: text(),
    addressLine2: text(),
    postalCode: text(),
    city: text(),
    /** Collective agreement, 4 digits; null when the company has none. */
    idcc: text(),
    /** Work accident rate (taux AT/MP), as a percentage (2.2100 = 2.21 %). A string: numeric is exact. */
    atMpRate: numeric({ precision: 7, scale: 4 }),
    /** Headcount (effectif) set by hand; null means computed from the employees. */
    headcountOverride: integer(),
    /** First month paid with Payli, as YYYY-MM-DD. */
    firstPayrollDate: date({ mode: 'string' }),
    createdAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp({ withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    check('companies_legal_name_not_blank', sql`${table.legalName} ~ '[^[:space:]]'`),
    check('companies_siret_format', sql`${table.siret} ~ '^[0-9]{14}$'`),
    check('companies_ape_code_format', sql`${table.apeCode} ~ '^[0-9]{4}[A-Z]$'`),
    check('companies_postal_code_format', sql`${table.postalCode} ~ '^[0-9]{5}$'`),
    check('companies_idcc_format', sql`${table.idcc} ~ '^[0-9]{4}$'`),
    check('companies_at_mp_rate_range', sql`${table.atMpRate} between 0 and 100`),
    check('companies_headcount_override_positive', sql`${table.headcountOverride} >= 0`),
  ],
);
