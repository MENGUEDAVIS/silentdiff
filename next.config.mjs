/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Keep sign-in links, reading receipts and submitted URLs out of development logs.
  logging: {
    incomingRequests: {
      ignore: [
        /^\/(?:en|fr)\/(?:app\/)?before-you-agree(?:\/lecture)?\?/,
        /^\/api\/auth\/(?:google|context)\/callback(?:\?|$)/,
        /^\/api\/(?:auth\/(?:verify-email|reset-password)|unsubscribe(?:\/tips)?)(?:\?|$)/,
        /^\/(?:en|fr)\/(?:reset-password|login)(?:\?|$)/,
      ],
    },
  },
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache, must-revalidate" }],
      },
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      {
        source: "/:locale(en|fr)/:area(app|admin)/:path*",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        source: "/:locale(en|fr)/footprint",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
      {
        source: "/api/:area(app|admin|auth)/:path*",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
      {
        source: "/:locale(en|fr)/:auth(login|reset-password|forgot-password)",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        source: "/:locale(en|fr)/before-you-agree/lecture",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "strict-origin" },
        ],
      },
      {
        source: "/:locale(en|fr)/before-you-agree",
        has: [{ type: "query", key: "q" }],
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
          { key: "Referrer-Policy", value: "strict-origin" },
        ],
      },
      {
        // A native POST with no-referrer sends Origin: null. Keep the origin
        // without exposing the login URL. Page metadata covers client navigation.
        source: "/:locale(en|fr)/login",
        headers: [{ key: "Referrer-Policy", value: "strict-origin" }],
      },
      {
        source: "/:locale(en|fr)/:recovery(reset-password|forgot-password)",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
      {
        source: "/api/:action(auth|unsubscribe)/:path*",
        headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
      },
    ];
  },
};

export default nextConfig;
