'use server';

/**
 * Company onboarding calls, run on the Next server: the browser never calls the API directly.
 * The API validates every body (`CompanyLookupQuerySchema`, `OnboardingDraftSchema`,
 * `CompanyInputSchema`).
 */
import type {
  Company,
  CompanyInput,
  CompanyLookupResult,
  OnboardingDraft,
  SavedOnboardingDraft,
} from '@payli/contracts';

import type { SerializedApiError } from '@/app/(auth)/actions';
import { ApiClientError, unwrap } from '@/lib/api';
import { createSessionApiClient } from '@/lib/session';

export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: SerializedApiError };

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

export async function searchCompanies(q: string): Promise<ActionResult<CompanyLookupResult[]>> {
  const api = await createSessionApiClient();
  return settle(
    async () => (await unwrap(await api.company.lookup.$get({ query: { q } }))).results,
  );
}

export async function saveOnboardingDraft(
  draft: OnboardingDraft,
): Promise<ActionResult<SavedOnboardingDraft>> {
  const api = await createSessionApiClient();
  return settle(async () => unwrap(await api.company['onboarding-draft'].$put({ json: draft })));
}

/** Saves the legal data; the API deletes the onboarding draft in the same transaction. */
export async function saveCompany(input: CompanyInput): Promise<ActionResult<Company>> {
  const api = await createSessionApiClient();
  return settle(async () => unwrap(await api.company.$put({ json: input })));
}
