import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Converted scans are read from disk at request time (by id), which the file
  // tracer cannot see: ship them with every server function.
  outputFileTracingIncludes: {
    "/**": ["./data/scans/**/*"],
    // The headless browser for screenshots is loaded by path at run time.
    "/api/web-check": ["./node_modules/@sparticuz/chromium/bin/**/*"],
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
