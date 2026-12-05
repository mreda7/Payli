'use server';

/**
 * Sign-up, log-in and log-out, run on the Next server: the browser never calls the API directly.
 * The API (Better Auth) validates the body; its session cookie is set (or cleared) on the Next
 * response.
 */
import type { ApiErrorCode, SignInBody, SignUpBody } from '@payli/contracts';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { API_URL, ApiClientError, createApiClient, unwrap } from '@/lib/api';
import { relayCookies } from '@/lib/session';
import { SESSION_COOKIE } from '@/lib/session-cookie';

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
function authClient(headers: Record<string, string> = {}) {
  return createApiClient(API_URL, { headers: { ...headers, origin: new URL(API_URL).origin } });
}

export async function signUp(body: SignUpBody): Promise<AuthActionResult> {
  return settle(await authClient().api.auth['sign-up'].email.$post({ json: body }));
}

export async function signIn(body: SignInBody): Promise<AuthActionResult> {
  return settle(await authClient().api.auth['sign-in'].email.$post({ json: body }));
}

/**
 * Ends the session in the API, then on this site, and goes to the log-in page. The local cookie
 * is removed even when the API call fails (session already expired, API unreachable).
 */
export async function signOut(): Promise<void> {
  const store = await cookies();
  try {
    const response = await authClient({ cookie: store.toString() }).api.auth['sign-out'].$post();
    await relayCookies(response);
  } catch (error) {
    console.error('Sign-out: API call failed, the local session is cleared anyway', error);
  }
  // Not store.delete(): its Set-Cookie lacks `Secure`, which a `__Secure-` cookie requires, so the
  // browser would ignore it (and it would replace the API's own clearing cookie).
  store.set(SESSION_COOKIE, '', {
    maxAge: 0,
    path: '/',
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
  });
  redirect('/login');
}
