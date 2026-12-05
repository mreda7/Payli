/**
 * Optimistic guard: without a session cookie, a protected page redirects to /login, which
 * returns to it after log-in. The `(app)` layout then checks the session against the API.
 */
import { NextResponse, type NextRequest } from 'next/server';

import { PUBLIC_PATHS } from '@/lib/redirect';
import { SESSION_COOKIE } from '@/lib/session-cookie';

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if ((PUBLIC_PATHS as readonly string[]).includes(pathname)) return NextResponse.next();
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();

  const login = new URL('/login', request.url);
  const target = `${pathname}${search}`;
  if (target !== '/') login.searchParams.set('next', target);
  return NextResponse.redirect(login);
}

export const config = {
  // Pages only: not Next's assets, nor files with an extension (icons, robots.txt…).
  matcher: ['/((?!_next/static|_next/image|.*\\..*).*)'],
};
