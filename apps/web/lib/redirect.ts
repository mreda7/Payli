import type { Route } from 'next';

/** Pages reachable without a session. */
export const PUBLIC_PATHS = ['/login', '/signup', '/verify-email'] as const;

const FALLBACK: Route = '/';

/**
 * Page to go to after log-in, from the `next` query parameter. Only a path of this site is
 * accepted (no `//evil.com`, no `https://…`): anything else falls back to the dashboard.
 */
export function safeRedirect(next: unknown): Route {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//')) return FALLBACK;
  // Browsers drop tabs and newlines and read `\` as `/`: `/\tevil` or `/\evil` would leave.
  for (let i = 0; i < next.length; i += 1) {
    if (next[i] === '\\' || next.charCodeAt(i) < 0x20) return FALLBACK;
  }
  const { pathname } = new URL(next, 'http://payli.local');
  if ((PUBLIC_PATHS as readonly string[]).includes(pathname)) return FALLBACK;
  return next;
}
