import type { NextConfig } from "next";

const backendUrl = (
  process.env.BACKEND_URL ?? "http://localhost:4000"
).replace(/\/+$/, "");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // The (app) group is auth-gated by a client layout that renders a
    // session splash until the session check resolves, so child segments
    // are intentionally dropped from prerender. Instant-navigation
    // validation cannot inspect those segments; opt out of implicit
    // validation app-wide (routes can still opt in with `instant`).
    instantInsights: {
      validationLevel: "manual-warning",
    },
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendUrl}/api/v1/:path*`,
      },
    ];
  },
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
