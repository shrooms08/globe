import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // This repo is the project root (silences the warning about a lockfile in the home directory).
  turbopack: { root: process.cwd() },
};

export default nextConfig;
