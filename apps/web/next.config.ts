import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@sketchforge/schema", "@sketchforge/geometry", "@sketchforge/materials"],
};

export default nextConfig;
