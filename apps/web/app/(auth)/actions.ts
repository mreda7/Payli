'use server';

/**
 * Sign-up and log-in, run on the Next server: the browser never calls the API directly. The API
 * (Better Auth) validates the body; on success its session cookie is set on the Next response.
 */
import type { ApiErrorCode, SignInBody, SignUpBody } from '@payli/contracts';

import { API_URL, ApiClientError, createApiClient, unwrap } from '@/lib/api';
import { relayCookies } from '@/lib/session';

/** An `ApiClientError` in plain data, as a Server Action can only return serializable values. */
export interface SerializedApiError {
  status: number;
  code: ApiErrorCode;
  message: string;
  details?: unknown;
}

export type AuthActionResult = { ok: true } | { ok: false; error: SerializedApiError };

async function settle(response: Parameters<typeof unwrap>[0]): Promise<AuthActionResult> {
  try {
    await unwrap(response);
  } catch (error) {
    if (!(error instanceof ApiClientError)) throw error;
    const { status, code, message, details } = error;
    return { ok: false, error: { status, code, message, details } };
  }
  await relayCookies(response);
  return { ok: true };
}

/**
 * Server-to-server client. Node's fetch sends `Sec-Fetch-Mode`, so Better Auth's CSRF check wants
 * a trusted `Origin`: the API's own one, as the call comes from the Next server. The browser's
 * request is already checked by Next, which rejects a Server Action called from another site.
 */
function authClient() {
  return createApiClient(API_URL, { headers: { origin: new URL(API_URL).origin } });
}

export async function signUp(body: SignUpBody): Promise<AuthActionResult> {
  return settle(await authClient().api.auth['sign-up'].email.$post({ json: body }));
}

export async function signIn(body: SignInBody): Promise<AuthActionResult> {
  return settle(await authClient().api.auth['sign-in'].email.$post({ json: body }));
}
