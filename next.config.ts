import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    agentUpgrade: "security",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  images: {
    // All platform logos are local — no remote domains needed
    unoptimized: false,
    localPatterns: [
      { pathname: "/logos/**" },
      { pathname: "/brand/**" },
      { pathname: "/icons/**" },
    ],
  },
};

export default nextConfig;
