/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ['@octokit/rest'],
  },
  
  // The cloud-deploy dashboard was removed: it stored nothing on a server and never ran generated code.
  async redirects() {
    return [{ source: '/dashboard', destination: '/convert', permanent: false }];
  },

  // Ensure docs directory isn't processed by Next.js
  async headers() {
    return [
      {
        source: '/docs/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, stale-while-revalidate=86400',
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
