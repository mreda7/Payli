import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Les packages du workspace (@payli/contracts…) sont transpilés par Turbopack.
  typedRoutes: true,
};

export default nextConfig;
