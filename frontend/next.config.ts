import type { NextConfig } from "next";
import { resolve } from "node:path";

const nextConfig: NextConfig = {
  /* config options here */
  distDir: process.env.NEXT_DIST_DIR || ".next",
  devIndicators: false,
  reactCompiler: true,
  transpilePackages: ['lucide-react'],
  turbopack: {
    root: resolve(__dirname, './'),
  }
};

export default nextConfig;
