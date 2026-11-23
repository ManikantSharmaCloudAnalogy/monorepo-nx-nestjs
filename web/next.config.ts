import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";
const defaultApiOrigin = isProduction
  ? "https://monorepo-nx-nestjs-api-yani.vercel.app"
  : "http://localhost:3009";

const apiOrigin = (() => {
  const configuredOrigin = process.env.API_ORIGIN?.trim();
  if (!configuredOrigin) {
    return defaultApiOrigin;
  }

  const originWithProtocol = /^https?:\/\//i.test(configuredOrigin)
    ? configuredOrigin
    : `${isProduction ? "https" : "http"}://${configuredOrigin}`;

  try {
    const url = new URL(originWithProtocol);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("API_ORIGIN must use HTTP or HTTPS");
    }

    return url.origin;
  } catch (error) {
    console.warn(
      `[Next config] Invalid API_ORIGIN; using ${defaultApiOrigin}. Set API_ORIGIN to an HTTP(S) API origin.`,
      error,
    );
    return defaultApiOrigin;
  }
})();

const nextConfig: NextConfig = {
  /* config options here */
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
  experimental: {
    agentFeedback: true,
    agentUpgrade: "security",
  },
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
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
