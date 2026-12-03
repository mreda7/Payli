/**
 * Next.js server instrumentation: starts Sentry on the Node runtime and reports
 * errors from Server Components, route handlers and server actions.
 */
import * as Sentry from '@sentry/nextjs';

export async function register() {
  if (process.env['NEXT_RUNTIME'] === 'nodejs') {
    await import('./sentry.server.config');
  }
}

export const onRequestError = Sentry.captureRequestError;
