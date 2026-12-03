/**
 * Sentry in the browser. Off when NEXT_PUBLIC_SENTRY_DSN is unset. No Session Replay:
 * screens show salaries and social security numbers.
 */
import { sentryOptions } from '@payli/observability';
import * as Sentry from '@sentry/nextjs';

// Literal process.env reads: Next inlines NEXT_PUBLIC_* variables at build time.
const options = sentryOptions({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
  tracesSampleRate: process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE,
});

if (options) Sentry.init(options);

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
