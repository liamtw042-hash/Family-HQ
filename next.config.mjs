/** @type {import('next').NextConfig} */
const nextConfig = {
  // We type-check on build (that's the gate). ESLint config is optional here,
  // so don't let a missing eslint setup fail the production build.
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
