/**
 * The current user's company (M1-US1): `GET /company` reads it, `PUT /company` writes its legal
 * data. There is no company id in the path: the session's `companyId` alone picks the row.
 *
 * Once a payroll campaign of the company is closed, every `PUT` first writes the company as it
 * was to `company_history`, in the same transaction, so a closed payslip can still be traced to
 * the legal data it used.
 *
 * `GET /company/lookup?q=…` searches the public company directory to prefill onboarding (see
 * `company-lookup.ts`).
 *
 * `GET` and `PUT /company/onboarding-draft` keep the onboarding as the user left it, values still
 * being typed included. A successful `PUT /company` deletes the draft in its transaction.
 */
import {
  CompanyInputSchema,
  CompanyLookupQuerySchema,
  type CompanyLookupResponse,
  OnboardingDraftSchema,
  type OnboardingDraft,
  type OnboardingDraftResponse,
  rateFromPercent,
  rateToPercent,
  type Company,
  type ParsedCompanyInput,
  type SavedOnboardingDraft,
} from '@payli/contracts';
import { schema } from '@payli/db';
import { eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { Hono } from 'hono';

import { requireAuth, type Auth, type AuthEnv } from './auth.ts';
import { createCompanyLookup, type CompanyLookup } from './company-lookup.ts';
import { ApiError } from './errors.ts';
import { validate } from './validation.ts';

const { companies, companyHistory, companyOnboardingDrafts } = schema;

type Database = PostgresJsDatabase<typeof schema>;
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type CompanyRow = typeof companies.$inferSelect;
type DraftRow = typeof companyOnboardingDrafts.$inferSelect;

/** Whether a company has at least one closed payroll campaign. */
export type HasClosedCampaign = (tx: Transaction, companyId: string) => Promise<boolean>;

/** No campaign can be closed until payroll runs exist (M4): changes are not recorded yet. */
export const noClosedCampaign: HasClosedCampaign = () => Promise.resolve(false);

export interface CompanyDeps {
  auth: Auth;
  db: Database;
  /** Decides whether a `PUT` is recorded in `company_history`. Defaults to `noClosedCampaign`. */
  hasClosedCampaign?: HasClosedCampaign | undefined;
  /** Searches the public company directory. Defaults to `createCompanyLookup()`. */
  companyLookup?: CompanyLookup | undefined;
}

/** Legal fields that must all be filled before payroll can start. */
const REQUIRED_FIELDS = [
  'legalName',
  'siret',
  'apeCode',
  'addressLine1',
  'postalCode',
  'city',
  'atMpRate',
  'firstPayrollDate',
] as const satisfies readonly (keyof CompanyRow)[];

/** Headcount computed from the employees: none can exist until M2 adds them. */
const COMPUTED_HEADCOUNT = 0;

/** A `companies` row as the `Company` contract. */
export function toCompany(row: CompanyRow): Company {
  return {
    id: row.id,
    legalName: row.legalName,
    siret: row.siret,
    apeCode: row.apeCode,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    postalCode: row.postalCode,
    city: row.city,
    idcc: row.idcc,
    atMpRate: row.atMpRate === null ? null : rateFromPercent(row.atMpRate),
    headcountOverride: row.headcountOverride,
    headcount: row.headcountOverride ?? COMPUTED_HEADCOUNT,
    firstPayrollDate: row.firstPayrollDate,
    onboardingComplete: REQUIRED_FIELDS.every((field) => row[field] !== null),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The `companies` columns written by `PUT /company`. */
function toColumns(input: ParsedCompanyInput) {
  return { ...input, atMpRate: rateToPercent(input.atMpRate) };
}

/** A `company_onboarding_drafts` row as the `SavedOnboardingDraft` contract. */
function toSavedDraft(row: DraftRow): SavedOnboardingDraft {
  // Only `PUT /company/onboarding-draft` writes `data`, always parsed by `OnboardingDraftSchema`.
  const draft = row.data as OnboardingDraft;
  return { ...draft, updatedAt: row.updatedAt.toISOString() };
}

/** Postgres error code of an error, whether raw or wrapped by Drizzle in `cause`. */
function pgErrorCode(error: unknown): unknown {
  for (let current = error; current instanceof Error; current = current.cause) {
    const { code } = current as { code?: unknown };
    if (code !== undefined) return code;
  }
  return undefined;
}

/** Postgres unique violation, whether raw or wrapped by Drizzle in `cause`. */
function isUniqueViolation(error: unknown): boolean {
  return pgErrorCode(error) === '23505';
}

/** Every user has a company (`users.company_id` is required): a missing one is a broken setup. */
function companyNotFound(): never {
  throw new Error('Session company not found');
}

export function companyRoutes({
  auth,
  db,
  hasClosedCampaign = noClosedCampaign,
  companyLookup = createCompanyLookup(),
}: CompanyDeps) {
  return new Hono<AuthEnv>()
    .use(requireAuth(auth))
    .get('/', async (c) => {
      const [row] = await db
        .select()
        .from(companies)
        .where(eq(companies.id, c.get('companyId')));
      if (!row) companyNotFound();
      return c.json(toCompany(row), 200);
    })
    .get('/lookup', validate('query', CompanyLookupQuerySchema), async (c) => {
      const results = await companyLookup.search(c.get('userId'), c.req.valid('query').q);
      return c.json({ results } satisfies CompanyLookupResponse, 200);
    })
    .get('/onboarding-draft', async (c) => {
      const [row] = await db
        .select()
        .from(companyOnboardingDrafts)
        .where(eq(companyOnboardingDrafts.companyId, c.get('companyId')));
      return c.json((row ? toSavedDraft(row) : null) satisfies OnboardingDraftResponse, 200);
    })
    .put('/onboarding-draft', validate('json', OnboardingDraftSchema), async (c) => {
      const companyId = c.get('companyId');
      const data = c.req.valid('json');
      let row: DraftRow | undefined;
      try {
        [row] = await db
          .insert(companyOnboardingDrafts)
          .values({ companyId, data })
          .onConflictDoUpdate({
            target: companyOnboardingDrafts.companyId,
            set: { data, updatedAt: new Date() },
          })
          .returning();
      } catch (error) {
        // A failed query carries its parameters, the typed values, in its message: only the
        // Postgres code goes on to the logs and Sentry, so the error is not attached as `cause`.
        // eslint-disable-next-line preserve-caught-error
        throw new Error(`Onboarding draft write failed (${String(pgErrorCode(error))})`);
      }
      return c.json(toSavedDraft(row ?? companyNotFound()) satisfies SavedOnboardingDraft, 200);
    })
    .put('/', validate('json', CompanyInputSchema), async (c) => {
      const companyId = c.get('companyId');
      const userId = c.get('userId');
      const columns = toColumns(c.req.valid('json'));
      try {
        const row = await db.transaction(async (tx) => {
          // Locks the row: two concurrent changes are recorded one after the other.
          const [previous] = await tx
            .select()
            .from(companies)
            .where(eq(companies.id, companyId))
            .for('update');
          if (!previous) companyNotFound();
          if (await hasClosedCampaign(tx, companyId)) {
            await tx.insert(companyHistory).values({ companyId, changedBy: userId, previous });
          }
          const [updated] = await tx
            .update(companies)
            .set(columns)
            .where(eq(companies.id, companyId))
            .returning();
          // The legal data is saved: the onboarding is over, its draft goes.
          await tx
            .delete(companyOnboardingDrafts)
            .where(eq(companyOnboardingDrafts.companyId, companyId));
          return updated ?? companyNotFound();
        });
        return c.json(toCompany(row), 200);
      } catch (error) {
        // `siret` is the only unique column written here.
        if (isUniqueViolation(error)) {
          throw new ApiError(
            409,
            'CONFLICT',
            'Ce SIRET est déjà utilisé par une autre entreprise',
            {
              details: { field: 'siret' },
              cause: error,
            },
          );
        }
        throw error;
      }
    });
}
