'use server';

/**
 * Employee list calls, run on the Next server: the browser never calls the API directly. The API
 * validates the query (`EmployeeListQuerySchema`) and scopes it to the session's company.
 */
import type { EmployeeListResponse } from '@payli/contracts';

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

export async function listEmployees({
  q,
  page,
  archived,
}: EmployeeListInput): Promise<ActionResult<EmployeeListResponse>> {
  const api = await createSessionApiClient();
  const search = q.trim();
  try {
    const data = await unwrap(
      await api.employees.$get({
        query: {
          ...(search === '' ? {} : { q: search }),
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
