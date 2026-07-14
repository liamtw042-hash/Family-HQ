/** @type {import('next').NextConfig} */
const nextConfig = {
  // Allow building into a scratch dir (NEXT_DIST_DIR=.next-scratch) so a
  // verification build never clobbers the .next a dev server is using.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // We type-check on build (that's the gate). ESLint config is optional here,
  // so don't let a missing eslint setup fail the production build.
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;
