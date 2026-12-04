import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "node_modules/",
      ".cache/",
      "data/generated/",
      "dist/",
      "test-results/",
      "playwright-report/",
      ".wrangler/",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // harness/ はテスト専用ページ。tests/ の架空データを読んでよい(DESIGN.md 4.7)
    files: ["src/**/*.{ts,tsx}", "harness/**/*.{ts,tsx}"],
    languageOptions: { globals: globals.browser },
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // アプリのコードから、テスト専用の架空データと全遺伝子のファイルを読まない(DESIGN.md 4.7・7.5)
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/**/*.test.ts", "src/**/*.test-util.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["**/tests/**"], message: "アプリのコードから tests/ を読まないでください(DESIGN.md 4.7)" },
            { group: ["**/data/generated/**"], message: "全遺伝子のファイルはアプリに入れません(DESIGN.md 7.5)" },
          ],
        },
      ],
    },
  },
);
