import path from 'node:path';

import { withSentryConfig } from '@sentry/nextjs/config';
import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const nextConfig: NextConfig = {
  // Les packages du workspace (@payli/contracts…) sont transpilés par Turbopack.
  typedRoutes: true,
  // The Docker image (NEXT_OUTPUT=standalone) ships only the server and the files it needs.
  // The trace root is the monorepo root, so workspace packages are included.
  ...(process.env['NEXT_OUTPUT'] === 'standalone' && {
    output: 'standalone',
    outputFileTracingRoot: path.join(import.meta.dirname, '../..'),
  }),
};

// Loads the i18n configuration from ./i18n/request.ts.
const withNextIntl = createNextIntlPlugin();

// Source maps and the release are uploaded only when SENTRY_AUTH_TOKEN is set (CI on main).
// The release name (git SHA) is also injected into the browser bundle.
export default withSentryConfig(withNextIntl(nextConfig), {
  org: process.env['SENTRY_ORG'],
  project: process.env['SENTRY_PROJECT_WEB'],
  authToken: process.env['SENTRY_AUTH_TOKEN'],
  release: { name: process.env['SENTRY_RELEASE'] },
  sourcemaps: { deleteSourcemapsAfterUpload: true },
  widenClientFileUpload: true,
  telemetry: false,
  silent: !process.env['CI'],
});
