/**
 * Session of the person browsing, read on the Next server. The session cookie is set by Better
 * Auth (API) and relayed by the auth Server Actions; Next forwards it to the API on each call.
 */
import type { MeResponse } from '@payli/contracts';
import { cookies } from 'next/headers';
import { cache } from 'react';

import { ApiClientError, createApiClient, unwrap } from './api';
import { SESSION_COOKIE } from './session-cookie';
import { parseSetCookie } from './set-cookie';

/** API client that sends the browser's cookies along, for routes behind `requireAuth`. */
export async function createSessionApiClient() {
  const cookieHeader = (await cookies()).toString();
  return createApiClient(undefined, { headers: { cookie: cookieHeader } });
}

/**
 * The current session, or null when there is none or it is no longer valid (401). Read once per
 * server render: the layout and the page share the same call.
 */
export const getSession = cache(async (): Promise<MeResponse | null> => {
  if (!(await cookies()).has(SESSION_COOKIE)) return null;
  const api = await createSessionApiClient();
  try {
    return await unwrap(await api.me.$get());
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) return null;
    throw error;
  }
});

/** Sets on the Next response the cookies the API set (only in Server Actions). */
export async function relayCookies(response: Response): Promise<void> {
  const store = await cookies();
  for (const header of response.headers.getSetCookie()) {
    const cookie = parseSetCookie(header);
    if (cookie) store.set(cookie.name, cookie.value, cookie.options);
  }
}
