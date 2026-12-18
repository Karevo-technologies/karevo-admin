import type { NextConfig } from "next";

// The app calls a relative /api/v1 so the admin refresh cookie stays
// same-origin (it is SameSite=Strict). Forward those calls to the API.
const API_PROXY_TARGET = process.env.API_PROXY_TARGET ?? "http://localhost:4000";

const nextConfig: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_PROXY_TARGET}/api/:path*` }];
  },
};

export default nextConfig;
