import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Each page is per user and reads the session, and nothing is cached. Thus Cache Components is
  // off: a page can read cookies(), headers(), and searchParams, and call redirect(), without a
  // <Suspense> boundary. `partialPrefetching` requires Cache Components, so it is not set.
  cacheComponents: false,
  // CCXT is loaded from node_modules at run time and not bundled: its code for other exchanges
  // imports optional packages (for example protobufjs) that are not installed, and the bundler fails.
  serverExternalPackages: ["ccxt"],
  // `next dev` must not write its own blocks into the AGENTS.md of the repository.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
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
