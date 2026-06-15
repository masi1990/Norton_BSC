import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      { source: "/admin", destination: "/setup", permanent: false },
      { source: "/setups", destination: "/setup", permanent: false },
      { source: "/strategy-hierarchy", destination: "/setup?focus=strategy", permanent: false }
    ];
  }
};

export default nextConfig;
