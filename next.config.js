/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ['better-sqlite3']
  },
  images: {
    domains: ['fonts.gstatic.com'],
  },
  async rewrites() {
    return {
      // Serve the Leadership OS dashboard (public/os.html) at the root; it talks to /api/chat.
      beforeFiles: [{ source: '/', destination: '/os.html' }],
    }
  },
  async headers() {
    return [
      {
        source: '/api/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
        ],
      },
    ]
  },
}

module.exports = nextConfig
