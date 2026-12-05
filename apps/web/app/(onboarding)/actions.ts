'use server';

/**
 * Company directory search of the onboarding, run on the Next server: the browser never calls
 * the API directly. The API validates the query (`CompanyLookupQuerySchema`).
 */
import type { CompanyLookupResult } from '@payli/contracts';

import type { SerializedApiError } from '@/app/(auth)/actions';
import { ApiClientError, unwrap } from '@/lib/api';
import { createSessionApiClient } from '@/lib/session';

export type CompanyLookupActionResult =
  { ok: true; results: CompanyLookupResult[] } | { ok: false; error: SerializedApiError };

export async function searchCompanies(q: string): Promise<CompanyLookupActionResult> {
  const api = await createSessionApiClient();
  try {
    const { results } = await unwrap(await api.company.lookup.$get({ query: { q } }));
    return { ok: true, results };
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    const { status, code, message, details } = error;
    return { ok: false, error: { status, code, message, details } };
  }
}
