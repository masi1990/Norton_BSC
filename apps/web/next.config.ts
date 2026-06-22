import type { NextConfig } from "next";

const apiPort = process.env.API_PROXY_PORT ?? "3021";
const apiOrigin = `http://127.0.0.1:${apiPort}`;

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/admin", destination: "/setup", permanent: false },
      { source: "/setups", destination: "/setup", permanent: false },
      { source: "/strategy-hierarchy", destination: "/setup?focus=strategy", permanent: false }
    ];
  },
  async rewrites() {
    return [
      { source: "/health", destination: `${apiOrigin}/health` },
      { source: "/api/:path*", destination: `${apiOrigin}/api/:path*` }
    ];
  }
};

export default nextConfig;
