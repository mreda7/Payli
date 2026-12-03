/** Sentry on the Next.js server. Off when SENTRY_DSN is unset. */
import { originPattern, sentryOptions } from '@payli/observability';
import * as Sentry from '@sentry/nextjs';

import { API_URL } from './lib/api';

const options = sentryOptions({
  dsn: process.env['SENTRY_DSN'],
  environment: process.env['SENTRY_ENVIRONMENT'],
  release: process.env['SENTRY_RELEASE'],
  tracesSampleRate: process.env['SENTRY_TRACES_SAMPLE_RATE'],
});

if (options) {
  Sentry.init({
    ...options,
    // Trace headers (sentry-trace, baggage) go to our API only, never to third parties:
    // the API continues the same trace.
    tracePropagationTargets: [originPattern(API_URL)],
  });
}
