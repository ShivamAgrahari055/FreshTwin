import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname),
  env: {
    NEXT_CONFIG_API_URL: process.env.NEXT_CONFIG_API_URL || process.env.NEXT_PUBLIC_API_URL || "",
  },
};

export default nextConfig;
