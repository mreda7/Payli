'use server';

/**
 * Sign-up, email verification, log-in and log-out, run on the Next server: the browser never calls
 * the API directly. The API (Better Auth) validates the body; its session cookie is set (or
 * cleared) on the Next response. Sign-up and resend open no session: they answer the same
 * whatever the address, and the link sent by email verifies it.
 */
import {
  AuthErrorReason,
  type ApiErrorCode,
  type ResendVerificationBody,
  type SignInBody,
  type SignUpBody,
} from '@payli/contracts';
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

export async function resendVerification(body: ResendVerificationBody): Promise<AuthActionResult> {
  return settle(await authClient().api.auth['send-verification-email'].$post({ json: body }));
}

export type VerifyEmailResult = 'verified' | 'expired' | 'invalid';

/**
 * Verifies the token of the email link, for the `/verify-email` page. Another failure than a bad
 * token (API down, 5xx) is thrown, for the error page.
 */
export async function verifyEmail(token: string): Promise<VerifyEmailResult> {
  try {
    await unwrap(await authClient().api.auth['verify-email'].$get({ query: { token } }));
    return 'verified';
  } catch (error) {
    if (!(error instanceof ApiClientError) || error.status >= 500) throw error;
    const reason = (error.details as { reason?: unknown } | undefined)?.reason;
    return reason === AuthErrorReason.TOKEN_EXPIRED ? 'expired' : 'invalid';
  }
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
