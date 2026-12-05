/**
 * The company onboarding as the user left it (M1-US1), one row per company: values may still be
 * incomplete or wrong, so they stay in `data` and never touch the `companies` columns. The API
 * deletes the row once `PUT /company` saves the legal data.
 */
import { jsonb, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

import { companies } from './company.ts';

export const companyOnboardingDrafts = pgTable('company_onboarding_drafts', {
  companyId: uuid()
    .primaryKey()
    .references(() => companies.id, { onDelete: 'cascade' }),
  /** The `OnboardingDraft` contract, as JSON. */
  data: jsonb().$type<Record<string, unknown>>().notNull(),
  updatedAt: timestamp({ withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});
