import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['@react-pdf/renderer'],
  experimental: {
    // Uploaded documents / photos go through server actions.
    serverActions: { bodySizeLimit: '25mb' },
  },
  async headers() {
    const communs = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(), microphone=()' },
    ];
    return [
      {
        // Tout le site, SAUF /widget/… : intégration en iframe interdite.
        source: '/:path((?!widget(?:/|$)).*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
          ...communs,
        ],
      },
      {
        // Canal 8 : widgets publics intégrables par un journal ou un bulletin
        // municipal (sites en HTTPS uniquement). Pages sans donnée personnelle.
        source: '/widget/:path*',
        headers: [{ key: 'Content-Security-Policy', value: 'frame-ancestors https:' }, ...communs],
      },
    ];
  },
};

export default nextConfig;
