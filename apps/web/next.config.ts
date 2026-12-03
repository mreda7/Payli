import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const nextConfig: NextConfig = {
  // Les packages du workspace (@payli/contracts…) sont transpilés par Turbopack.
  typedRoutes: true,
};

// Charge la configuration i18n de ./i18n/request.ts.
export default createNextIntlPlugin()(nextConfig);
