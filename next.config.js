/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,

  // Vercel's image optimization is billed per transformed image. Keep each result for a month (the pictures rarely
  // change; a changed picture should get a new file name) and offer fewer widths, so each image has fewer versions.
  // The busiest images (piece-card illustrations, home page pictures, logo) skip optimization entirely: they're
  // served as ready-made files with `unoptimized`.
  images: {
    minimumCacheTTL: 2678400, // 31 days
    deviceSizes: [640, 828, 1080, 1200],
    imageSizes: [96, 128, 256, 384],
  },

  // The share-image routes (lib/og.tsx) read their fonts and pictures from disk.
  outputFileTracingIncludes: {
    '/api/og/**': ['./lib/og-fonts/*.woff', './public/assets/*.png', './public/assets/portraits/*', './public/covers/**/*'],
  },

  async redirects() {
    return [
      // Search now lives on the Cello Music page. Query strings are passed through,
      // and the page understands the old `?query=` parameter.
      { source: '/search-results', destination: '/cello-music', permanent: true },
      { source: '/coming-soon', destination: '/', permanent: false },
      // Playing the String Game (a teaching book, no music) moved from the catalogue to Literature on 2026-11-21.
      // Its piece page was a top Google landing page, so send visitors to the book.
      { source: '/cello-piece/31', destination: '/literature?q=string%20game', permanent: true },
      { source: '/composers/phyllis-young', destination: '/literature?q=phyllis%20young', permanent: true },
    ];
  },

  async headers() {
    return [
      {
        // Illustrations rarely change; let browsers and the CDN cache them for a week.
        source: '/assets/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }],
      },
      {
        // Book covers likewise.
        source: '/covers/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' }],
      },
    ];
  },
};

module.exports = nextConfig;
