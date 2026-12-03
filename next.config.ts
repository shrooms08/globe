import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["geoip-country"], // reads its data files from its own folder
  // Only the Dockerfile sets this: a small self-contained server instead of the whole node_modules folder.
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  // This repo is the project root (silences the warning about a lockfile in the home directory).
  turbopack: { root: process.cwd() },
};

export default nextConfig;
