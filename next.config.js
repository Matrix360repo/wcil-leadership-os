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
      beforeFiles: [
        { source: '/', destination: '/os.html' },
        // Board deck (PDF) for the client, behind the same PIN as every other page.
        { source: '/deck', destination: '/deck/WCIL_Leadership_OS_Board_Presentation_v11.pdf' },
      ],
    }
  },
  async headers() {
    return [
      {
        source: '/deck/:path*',
        headers: [
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
          { key: 'Cache-Control', value: 'private, no-store' },
        ],
      },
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
