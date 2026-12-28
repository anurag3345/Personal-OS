import type { NextConfig } from 'next';

export default {
  poweredByHeader: false,
  devIndicators: false,
  // Contains the database as a WebAssembly file, which cannot be bundled.
  serverExternalPackages: ['@electric-sql/pglite', 'pg'],
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' },
        { key: 'X-Robots-Tag', value: 'noindex' },
      ],
    },
    { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
  ],
} satisfies NextConfig;
