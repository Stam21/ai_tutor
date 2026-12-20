import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@ai-tutor/i18n', '@ai-tutor/content-schema'],
  // Same-origin proxy to the API, so auth cookies need no CORS setup.
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${process.env.API_URL ?? 'http://localhost:4000'}/api/:path*`,
      },
    ];
  },
};

export default config;
