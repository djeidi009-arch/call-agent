import css from "@eslint/css";
import tsParser from "@typescript-eslint/parser";
import iminovart from "@iminovart/eslint-plugin";
import { defineConfig, globalIgnores } from "eslint/config";

export default defineConfig([
  globalIgnores(["dist/**", "node_modules/**", "../static/**"]),
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
  },
  ...iminovart.configs.recommended,
  { files: ["**/*.css"], language: "css/css", plugins: { css } },
  ...iminovart.configs.css,
  {
    settings: { iminovart: { entryPoint: "src/index.css" } },
    rules: { "@iminovart/no-foreign-ui": ["error", { registryUrl: "https://iminovart-design.vercel.app/r" }] },
  },
]);
