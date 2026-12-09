'use server';

/**
 * Employee calls, run on the Next server: the browser never calls the API directly. The API
 * validates every query and body (`EmployeeListQuerySchema`, `EmployeeInputSchema`) and scopes
 * it to the session's company.
 */
import {
  EmployeeIdParamSchema,
  EmployeeInputSchema,
  EmployeeListQuerySchema,
  MeResponseSchema,
  type Employee,
  type EmployeeInput,
  type EmployeeListResponse,
} from '@payli/contracts';
import { revalidatePath } from 'next/cache';

import type { ActionResult } from '@/app/(onboarding)/actions';
import type { SerializedApiError } from '@/app/(auth)/actions';
import { ApiClientError, unwrap } from '@/lib/api';
import { validationError } from '@/lib/auth-errors';
import { createSessionApiClient, getSession } from '@/lib/session';

export interface EmployeeListInput {
  /** Company the list is shown for: it must still be the session's. */
  companyId: string;
  /** Name searched, as typed; empty for the whole list. */
  q: string;
  page: number;
  archived: boolean;
}

export async function listEmployees(
  input: EmployeeListInput,
): Promise<ActionResult<EmployeeListResponse>> {
  // A Server Action can be called with any argument: check it against the contract first.
  const raw: unknown = input;
  const fields: Partial<Record<keyof EmployeeListInput, unknown>> =
    typeof raw === 'object' && raw !== null ? raw : {};
  const parsed = EmployeeListQuerySchema.safeParse({
    q: fields.q,
    page: fields.page,
    archived: typeof fields.archived === 'boolean' ? String(fields.archived) : fields.archived,
  });
  const company = MeResponseSchema.shape.companyId.safeParse(fields.companyId);
  if (!parsed.success || !company.success) {
    return {
      ok: false,
      error: { status: 400, code: 'VALIDATION_ERROR', message: 'Invalid list query' },
    };
  }
  // Another tab may have opened a session on another company since this list was rendered: its
  // rows must not be cached under the company this list belongs to.
  const session = await getSession();
  if (session?.companyId !== company.data) {
    return {
      ok: false,
      error: { status: 401, code: 'UNAUTHORIZED', message: 'Session changed' },
    };
  }
  const { q, page, archived } = parsed.data;
  const api = await createSessionApiClient();
  try {
    const data = await unwrap(
      await api.employees.$get({
        query: {
          ...(q === undefined ? {} : { q }),
          page: String(page),
          archived: archived ? 'true' : 'false',
        },
      }),
    );
    return { ok: true, data };
  } catch (error) {
    // An API error becomes plain data, as a Server Action can only return serializable values.
    if (!(error instanceof ApiClientError)) throw error;
    const { status, code, message, details } = error;
    const serialized: SerializedApiError = { status, code, message, details };
    return { ok: false, error: serialized };
  }
}

/** An API error becomes plain data, as a Server Action can only return serializable values. */
async function settle<T>(call: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await call() };
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    const { status, code, message, details } = error;
    return { ok: false, error: { status, code, message, details } };
  }
}

/** A Server Action can be called with any argument: the body is checked against the contract. */
function invalidInput(error: Parameters<typeof validationError>[0]): ActionResult<never> {
  const { status, code, message, details } = validationError(error);
  return { ok: false, error: { status, code, message, details } };
}

/**
 * Another tab may have opened a session on another company since the form was rendered: its
 * values must not be written to that company.
 */
async function sessionChanged(companyId: unknown): Promise<ActionResult<never> | null> {
  const company = MeResponseSchema.shape.companyId.safeParse(companyId);
  const session = await getSession();
  if (company.success && session?.companyId === company.data) return null;
  return { ok: false, error: { status: 401, code: 'UNAUTHORIZED', message: 'Session changed' } };
}

/** A saved file is read again everywhere: browser Back never shows the values it replaced. */
function revalidateEmployees(result: ActionResult<Employee>): ActionResult<Employee> {
  if (result.ok) revalidatePath('/employees', 'layout');
  return result;
}

export async function createEmployee(
  companyId: string,
  input: EmployeeInput,
): Promise<ActionResult<Employee>> {
  const parsed = EmployeeInputSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const changed = await sessionChanged(companyId);
  if (changed) return changed;
  const api = await createSessionApiClient();
  return revalidateEmployees(
    await settle(async () => unwrap(await api.employees.$post({ json: parsed.data }))),
  );
}

export async function updateEmployee(
  companyId: string,
  id: string,
  input: EmployeeInput,
): Promise<ActionResult<Employee>> {
  const param = EmployeeIdParamSchema.safeParse({ id });
  if (!param.success) return invalidInput(param.error);
  const parsed = EmployeeInputSchema.safeParse(input);
  if (!parsed.success) return invalidInput(parsed.error);
  const changed = await sessionChanged(companyId);
  if (changed) return changed;
  const api = await createSessionApiClient();
  return revalidateEmployees(
    await settle(async () =>
      unwrap(await api.employees[':id'].$put({ param: param.data, json: parsed.data })),
    ),
  );
}

/** Archives the file: it leaves the active employees and becomes read-only. */
export async function archiveEmployee(
  companyId: string,
  id: string,
): Promise<ActionResult<Employee>> {
  const param = EmployeeIdParamSchema.safeParse({ id });
  if (!param.success) return invalidInput(param.error);
  const changed = await sessionChanged(companyId);
  if (changed) return changed;
  const api = await createSessionApiClient();
  return revalidateEmployees(
    await settle(async () =>
      unwrap(await api.employees[':id'].archive.$post({ param: param.data })),
    ),
  );
}
