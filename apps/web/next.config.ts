import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Workspace packages ship TS source; let Next transpile them.
  transpilePackages: ['@cafequest/types', '@cafequest/domain', '@cafequest/api-client'],
};

export default nextConfig;
