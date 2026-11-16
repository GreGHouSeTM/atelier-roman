import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  devIndicators: false,
  // Do not let `next dev` write an AGENTS.md file into the repository.
  agentRules: false,
};

export default nextConfig;
