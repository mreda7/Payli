'use server';

/**
 * Employee list calls, run on the Next server: the browser never calls the API directly. The API
 * validates the query (`EmployeeListQuerySchema`) and scopes it to the session's company.
 */
import { EmployeeListQuerySchema, type EmployeeListResponse } from '@payli/contracts';

import type { ActionResult } from '@/app/(onboarding)/actions';
import type { SerializedApiError } from '@/app/(auth)/actions';
import { ApiClientError, unwrap } from '@/lib/api';
import { createSessionApiClient } from '@/lib/session';

export interface EmployeeListInput {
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
  if (!parsed.success) {
    return {
      ok: false,
      error: { status: 400, code: 'VALIDATION_ERROR', message: 'Invalid list query' },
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
