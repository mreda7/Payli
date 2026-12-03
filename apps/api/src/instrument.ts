/**
 * Sentry setup, loaded before the app with `node --import ./src/instrument.ts`
 * so that HTTP and database calls are instrumented. Off when SENTRY_DSN is unset.
 */
import { sentryOptions } from '@payli/observability';
import * as Sentry from '@sentry/hono/node';

const options = sentryOptions({
  dsn: process.env['SENTRY_DSN'],
  environment: process.env['SENTRY_ENVIRONMENT'],
  release: process.env['SENTRY_RELEASE'],
  tracesSampleRate: process.env['SENTRY_TRACES_SAMPLE_RATE'],
});

if (options) Sentry.init(options);
