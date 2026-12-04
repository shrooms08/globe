import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["geoip-country"], // reads its data files from its own folder
  // Only the Dockerfile sets this: a small self-contained server instead of the whole node_modules folder.
  output: process.env.BUILD_STANDALONE ? "standalone" : undefined,
  // Read by share images while the server runs.
  outputFileTracingIncludes: { "/share/*": ["./src/server/share/fonts/*.ttf", "./src/components/Planet/baked/planet-32.bin.gz"] },
  // Title and preview tags always come in <head>, whoever asks. They never wait for anything.
  htmlLimitedBots: /.*/,
  // This repo is the project root (silences the warning about a lockfile in the home directory).
  turbopack: { root: process.cwd() },
};

export default nextConfig;
