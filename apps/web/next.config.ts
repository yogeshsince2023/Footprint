import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A second dev server or a build can use its own folder so it never clobbers a running `next dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  transpilePackages: ["@sketchforge/schema", "@sketchforge/geometry", "@sketchforge/materials"],
};

export default nextConfig;
