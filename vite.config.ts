import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { isDemoBranch } from "./scripts/lib/demo.js";

// Cloudflare のビルドが渡すブランチ名とコミット(Workers Builds は WORKERS_CI_*、Pages は CF_PAGES_*)。
// 画面の隅に出して、どの版のプレビューを見ているかを確かめられるようにする。
const env = process.env;
const branch = env.WORKERS_CI_BRANCH || env.CF_PAGES_BRANCH || "local";
const commit = (env.WORKERS_CI_COMMIT_SHA || env.CF_PAGES_COMMIT_SHA || "").slice(0, 7) || "dev";

export default defineConfig({
  plugins: [react()],
  define: {
    __BUILD_INFO__: JSON.stringify(`${branch} @ ${commit}`),
    // 架空の体の形の7株(?demo=shapes)をブランチのプレビューだけに入れる(段階 (2) の確認用・一時的。DESIGN.md 4.7)
    __DEMO_SHAPES__: JSON.stringify(isDemoBranch(env.WORKERS_CI_BRANCH)),
  },
  test: {
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
  },
});
