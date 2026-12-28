import js from "@eslint/js";
import tseslint from "typescript-eslint";
import hooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default tseslint.config(
  { ignores: [".next/", "out/", ".wrangler/", "next-env.d.ts"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { files: ["app/**/*.{ts,tsx}"], plugins: { "react-hooks": hooks },
    rules: { "react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "error" } },
  // The request and database code uses `any` widely. Tighten this when input validation is added.
  { rules: { "@typescript-eslint/no-explicit-any": "off" } },
);
