/**
 * Changes to a company once a payroll campaign is closed (M1-US1): the API writes the company
 * as it was before each change, so a closed payslip can still be traced to the legal data it
 * used. Before the first closure, changes are not recorded.
 */
import { desc } from 'drizzle-orm';
import { index, jsonb, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

import { users } from './auth.ts';
import { companies } from './company.ts';

export const companyHistory = pgTable(
  'company_history',
  {
    id: uuid().defaultRandom().primaryKey(),
    companyId: uuid()
      .notNull()
      .references(() => companies.id, { onDelete: 'cascade' }),
    /** Who made the change; null once that user is deleted. */
    changedBy: uuid().references(() => users.id, { onDelete: 'set null' }),
    changedAt: timestamp({ withTimezone: true }).defaultNow().notNull(),
    /** The `companies` row before the change, as JSON (camelCase keys). */
    previous: jsonb().$type<Record<string, unknown>>().notNull(),
  },
  (table) => [index('company_history_company_id_idx').on(table.companyId, desc(table.changedAt))],
);
