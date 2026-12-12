/** @type {import('next').NextConfig} */
const nextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  images: { unoptimized: true },
  experimental: {
    serverComponentsExternalPackages: ['cheerio', '@vercel/functions'],
  },
};

module.exports = nextConfig;
