import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  output: "standalone",
  // Pin the workspace root to this package. Without this, Next/Turbopack can
  // infer the wrong root when multiple lockfiles are present anywhere up the
  // tree and write build output into stray sibling/parent directories.
  turbopack: {
    root: path.resolve(__dirname),
  },
  outputFileTracingRoot: path.resolve(__dirname),
};

export default nextConfig;
