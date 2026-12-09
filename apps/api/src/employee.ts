/**
 * The employees of the current user's company (M2-US1): `GET /employees` lists them by page,
 * `POST /employees` hires one, `GET` and `PUT /employees/:id` read and change one, and
 * `POST /employees/:id/archive` archives one. There is no DELETE: past payslips refer to an
 * employee, so archiving (`archived_at`) is the only way out.
 *
 * Every query is filtered on the session's `companyId`: another company's employee, active or
 * archived, answers 404 exactly as a missing one, before any 409. An archived employee is
 * read-only.
 *
 * `POST`, and a `PUT` that changes the salary, the hours or a date the rule reads, refuse a base
 * salary below the SMIC (`smic.ts`) with a `422 SALARY_BELOW_SMIC`. Its details hold public legal
 * values only, and it is neither logged nor sent to Sentry, like every `ApiError`.
 *
 * The NIR, the salary and the address never reach an error: a failed query carries its
 * parameters in its message, so only the Postgres code is rethrown, without `cause`.
 */
import {
  EMPLOYEE_PAGE_SIZE,
  EmployeeIdParamSchema,
  EmployeeInputSchema,
  EmployeeListQuerySchema,
  cents,
  rateFromPercent,
  rateToPercent,
  type Employee,
  type EmployeeListItem,
  type EmployeeListResponse,
  type ParsedEmployeeInput,
} from '@payli/contracts';
import { schema } from '@payli/db';
import { and, asc, eq, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { Hono } from 'hono';

import { requireAuth, type Auth, type AuthEnv } from './auth.ts';
import { ApiError } from './errors.ts';
import { isUniqueViolation, pgErrorCode } from './pg-errors.ts';
import { createRateSetRepository, type RateSetRepository } from './rate-set-repository.ts';
import { checkSmic, smicReferenceDate } from './smic.ts';
import { validate } from './validation.ts';

const { employees } = schema;

type Database = PostgresJsDatabase<typeof schema>;
type EmployeeRow = typeof employees.$inferSelect;

export interface EmployeeDeps {
  auth: Auth;
  db: Database;
  /** The clock: archiving dates, and the SMIC in effect (BON-34). Defaults to the system time. */
  now?: (() => Date) | undefined;
  /** The rate reference the SMIC is read from. Defaults to the one in `db`. */
  rateSets?: RateSetRepository | undefined;
}

/** The NIR as the list shows it: its last 5 characters only. */
export function maskNir(nir: string): string {
  return `••••••••••${nir.slice(-5)}`;
}

/** Hundredths of an hour as a `numeric(6,2)`: 15_167 → `"151.67"`. */
function hoursToNumeric(hundredths: number): string {
  return `${String(Math.trunc(hundredths / 100))}.${String(hundredths % 100).padStart(2, '0')}`;
}

/** A `numeric(6,2)` as hundredths of an hour: `"151.67"` → 15_167. */
function hoursFromNumeric(numeric: string): number {
  const [units = '0', decimals = ''] = numeric.split('.');
  return Number(units) * 100 + Number(decimals.padEnd(2, '0').slice(0, 2));
}

/** An `employees` row as the `Employee` contract. */
export function toEmployee(row: EmployeeRow): Employee {
  return {
    id: row.id,
    lastName: row.lastName,
    firstName: row.firstName,
    nir: row.nir,
    birthDate: row.birthDate,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    postalCode: row.postalCode,
    city: row.city,
    jobTitle: row.jobTitle,
    classification: row.classification,
    status: row.status,
    contractType: row.contractType,
    hireDate: row.hireDate,
    exitDate: row.exitDate,
    monthlyHours: hoursFromNumeric(row.monthlyHours),
    baseSalary: cents(row.baseSalaryCents),
    pasRate: row.pasRate === null ? null : rateFromPercent(row.pasRate),
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** The `employees` columns written by `POST` and `PUT`. */
export function toEmployeeColumns(input: ParsedEmployeeInput) {
  const { monthlyHours, baseSalary, pasRate, ...rest } = input;
  return {
    ...rest,
    monthlyHours: hoursToNumeric(monthlyHours),
    baseSalaryCents: baseSalary,
    pasRate: pasRate === null ? null : rateToPercent(pasRate),
  };
}

function toListItem(row: EmployeeRow): EmployeeListItem {
  const { id, lastName, firstName, jobTitle, status, contractType, hireDate, exitDate } = row;
  return {
    ...{ id, lastName, firstName, jobTitle, status, contractType, hireDate, exitDate },
    maskedNir: maskNir(row.nir),
    archivedAt: row.archivedAt?.toISOString() ?? null,
  };
}

/** `q` as a literal ILIKE substring: `%`, `_` and `\` lose their meaning. */
function containsPattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, '\\$&')}%`;
}

/**
 * A failed query on `employees` without its parameters (the NIR, the salary, the address, the
 * search): only its Postgres code goes on to the logs and Sentry.
 */
function sanitized(error: unknown, action: string): Error {
  if (error instanceof ApiError) return error;
  if (isUniqueViolation(error)) {
    // The only unique index written is the active NIR of a company. Not attached as `cause`.
    return new ApiError(
      409,
      'EMPLOYEE_NIR_TAKEN',
      "Un salarié actif de l'entreprise a déjà ce numéro de sécurité sociale",
    );
  }
  return new Error(`Employee ${action} failed (${String(pgErrorCode(error))})`);
}

function notFound(): never {
  throw new ApiError(404, 'NOT_FOUND', 'Salarié introuvable');
}

/** Euros as French text, from integer cents: 189_735 → `1 897,35 €` (narrow no-break spaces). */
function formatEuros(amount: number): string {
  const units = Math.trunc(amount / 100).toLocaleString('fr-FR');
  return `${units},${String(amount % 100).padStart(2, '0')}\u00a0€`;
}

/** `YYYY-MM-DD` as `DD/MM/YYYY`. */
function formatDate(date: string): string {
  return date.split('-').reverse().join('/');
}

/** The fields whose change makes a `PUT` check the SMIC again. */
const SMIC_FIELDS = [
  'baseSalaryCents',
  'monthlyHours',
  'hireDate',
  'exitDate',
  'birthDate',
] as const;

function archived(): never {
  throw new ApiError(
    409,
    'EMPLOYEE_ARCHIVED',
    'Ce salarié est archivé : il ne peut plus être modifié',
  );
}

export function employeeRoutes({
  auth,
  db,
  now = () => new Date(),
  rateSets = createRateSetRepository(db),
}: EmployeeDeps) {
  /** Locks the company's employee for a change: 404 if missing or another company's, 409 if archived. */
  async function lockActive(
    tx: Parameters<Parameters<Database['transaction']>[0]>[0],
    companyId: string,
    id: string,
  ) {
    const [row] = await tx
      .select()
      .from(employees)
      .where(and(eq(employees.id, id), eq(employees.companyId, companyId)))
      .for('update');
    if (!row) notFound();
    if (row.archivedAt !== null) archived();
    return row;
  }

  /**
   * The `422 SALARY_BELOW_SMIC` the input deserves, or null. Read before any transaction: the
   * rate reference is not tenant data, and a test database has a single connection.
   */
  async function smicError(input: ParsedEmployeeInput): Promise<ApiError | null> {
    const referenceDate = smicReferenceDate(input, now());
    const rateSet = await rateSets.getRateSetWithFallback(referenceDate);
    const details = rateSet && checkSmic(input, referenceDate, rateSet);
    if (!details) return null;
    return new ApiError(
      422,
      'SALARY_BELOW_SMIC',
      `Le salaire de base est inférieur au SMIC : il doit atteindre au moins ${formatEuros(details.minimumSalary)} par mois pour ces horaires (SMIC en vigueur au ${formatDate(details.referenceDate)}).`,
      { details },
    );
  }

  return new Hono<AuthEnv>()
    .use(requireAuth(auth))
    .get('/', validate('query', EmployeeListQuerySchema), async (c) => {
      const { q, page, archived: showArchived } = c.req.valid('query');
      const filters: (SQL | undefined)[] = [
        eq(employees.companyId, c.get('companyId')),
        showArchived ? isNotNull(employees.archivedAt) : isNull(employees.archivedAt),
      ];
      if (q !== undefined) {
        const pattern = containsPattern(q);
        // "first last" and "last first" contain every substring of either name.
        filters.push(
          or(
            sql`(${employees.firstName} || ' ' || ${employees.lastName}) ilike ${pattern}`,
            sql`(${employees.lastName} || ' ' || ${employees.firstName}) ilike ${pattern}`,
          ),
        );
      }
      const where = and(...filters);
      try {
        // One snapshot: the total matches the page even while employees are being written.
        const { rows, total } = await db.transaction(
          async (tx) => ({
            rows: await tx
              .select()
              .from(employees)
              .where(where)
              .orderBy(asc(employees.lastName), asc(employees.firstName), asc(employees.id))
              .limit(EMPLOYEE_PAGE_SIZE)
              .offset((page - 1) * EMPLOYEE_PAGE_SIZE),
            total: await tx.$count(employees, where),
          }),
          { isolationLevel: 'repeatable read', accessMode: 'read only' },
        );
        return c.json(
          {
            items: rows.map(toListItem),
            page,
            pageSize: EMPLOYEE_PAGE_SIZE,
            total,
          } satisfies EmployeeListResponse,
          200,
        );
      } catch (error) {
        throw sanitized(error, 'list');
      }
    })
    .post('/', validate('json', EmployeeInputSchema), async (c) => {
      const input = c.req.valid('json');
      const belowSmic = await smicError(input);
      if (belowSmic) throw belowSmic;
      const columns = toEmployeeColumns(input);
      let row: EmployeeRow | undefined;
      try {
        [row] = await db
          .insert(employees)
          .values({ ...columns, companyId: c.get('companyId') })
          .returning();
      } catch (error) {
        throw sanitized(error, 'write');
      }
      if (!row) throw new Error('Employee insert returned no row');
      return c.json(toEmployee(row) satisfies Employee, 201);
    })
    .get('/:id', validate('param', EmployeeIdParamSchema), async (c) => {
      const [row] = await db
        .select()
        .from(employees)
        .where(
          and(
            eq(employees.id, c.req.valid('param').id),
            eq(employees.companyId, c.get('companyId')),
          ),
        );
      return c.json(toEmployee(row ?? notFound()) satisfies Employee, 200);
    })
    .put(
      '/:id',
      validate('param', EmployeeIdParamSchema),
      validate('json', EmployeeInputSchema),
      async (c) => {
        const companyId = c.get('companyId');
        const { id } = c.req.valid('param');
        const input = c.req.valid('json');
        const columns = toEmployeeColumns(input);
        const changesSmicFields = (current: EmployeeRow) =>
          SMIC_FIELDS.some((field) => current[field] !== columns[field]);
        // 404 and 409 first, then the SMIC, read outside the transaction (a test database has a
        // single connection) and only for a change the rule reads: a SMIC raise does not lock
        // other edits.
        const [before] = await db
          .select()
          .from(employees)
          .where(and(eq(employees.id, id), eq(employees.companyId, companyId)));
        if (!before) notFound();
        if (before.archivedAt !== null) archived();
        const checked = changesSmicFields(before);
        const belowSmic = checked ? await smicError(input) : null;
        let row: EmployeeRow | undefined;
        try {
          row = await db.transaction(async (tx) => {
            const current = await lockActive(tx, companyId, id);
            if (changesSmicFields(current)) {
              if (belowSmic) throw belowSmic;
              // Changed by another request since the check was skipped: the client retries.
              if (!checked) {
                throw new ApiError(409, 'CONFLICT', 'Ce salarié vient d’être modifié : réessayez');
              }
            }
            const [updated] = await tx
              .update(employees)
              .set(columns)
              .where(and(eq(employees.id, id), eq(employees.companyId, companyId)))
              .returning();
            return updated;
          });
        } catch (error) {
          throw sanitized(error, 'write');
        }
        return c.json(toEmployee(row ?? notFound()) satisfies Employee, 200);
      },
    )
    .post('/:id/archive', validate('param', EmployeeIdParamSchema), async (c) => {
      const companyId = c.get('companyId');
      const { id } = c.req.valid('param');
      let row: EmployeeRow | undefined;
      try {
        row = await db.transaction(async (tx) => {
          await lockActive(tx, companyId, id);
          const [updated] = await tx
            .update(employees)
            .set({ archivedAt: now() })
            .where(and(eq(employees.id, id), eq(employees.companyId, companyId)))
            .returning();
          return updated;
        });
      } catch (error) {
        throw sanitized(error, 'write');
      }
      return c.json(toEmployee(row ?? notFound()) satisfies Employee, 200);
    });
}
