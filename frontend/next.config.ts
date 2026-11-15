import type { NextConfig } from "next";
import path from "node:path";

// Local split-host check (see README "Two hosts"): hiandhello.localhost and app.hiandhello.localhost both resolve to this machine.
const nextConfig: NextConfig = {
  allowedDevOrigins: ["hiandhello.localhost", "app.hiandhello.localhost", "*.localhost"],
  output: "standalone",
  // Pin the workspace root to this package. Without this, Next/Turbopack can
  // infer the wrong root when multiple lockfiles are present anywhere up the
  // tree and write build output into stray sibling/parent directories.
  turbopack: {
    root: path.resolve(__dirname),
  },
  outputFileTracingRoot: path.resolve(__dirname),
  // The mock-data route reads "Mockup Data/landing" at runtime; make sure the standalone build ships it.
  outputFileTracingIncludes: {
    "/mockup-data/[name]": ["./Mockup Data/landing/**/*"],
  },
};

export default nextConfig;
