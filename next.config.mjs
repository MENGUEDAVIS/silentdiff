/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  // Keep single-use links and OAuth callbacks out of Next's development logs.
  logging: {
    incomingRequests: {
      ignore: [
        /^\/api\/auth\/(?:google|context)\/callback(?:\?|$)/,
        /^\/api\/(?:auth\/(?:verify-email|reset-password)|unsubscribe)(?:\?|$)/,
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
        source: "/:locale(en|fr)/app/:path*",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
      {
        source: "/:locale(en|fr)/:auth(login|reset-password|forgot-password)",
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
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
