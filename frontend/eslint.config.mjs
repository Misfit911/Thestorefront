import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([...nextVitals, globalIgnores([".next/**", "out/**", "next-env.d.ts", "lib/prompts/**"])]);

export default eslintConfig;
