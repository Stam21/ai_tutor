import type { NextConfig } from 'next';

const config: NextConfig = {
  transpilePackages: ['@ai-tutor/i18n', '@ai-tutor/content-schema'],
  // shortcut: no script/connect policy (Next inlines scripts, the game server address is known only at run time), add a nonce-based one if user HTML is ever rendered.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
        ],
      },
    ];
  },
  // Same-origin proxy to the API, so auth cookies need no CORS setup.
  async rewrites() {
    return [
      { source: '/.well-known/security.txt', destination: '/security.txt' },
      {
        source: '/api/:path*',
        destination: `${process.env.API_URL ?? 'http://localhost:4000'}/api/:path*`,
      },
    ];
  },
};

export default config;
