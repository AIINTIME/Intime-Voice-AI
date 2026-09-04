import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // stray workspace-root artifacts (see next.config.ts turbopack.root)
    "Intime-Voice-AI/**",
    "frontend/**",
  ]),
]);

export default eslintConfig;
