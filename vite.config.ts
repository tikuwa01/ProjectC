import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Cloudflare のビルドが渡すブランチ名とコミット(Workers Builds は WORKERS_CI_*、Pages は CF_PAGES_*)。
// 画面の隅に出して、どの版のプレビューを見ているかを確かめられるようにする。
const env = process.env;
const branch = env.WORKERS_CI_BRANCH || env.CF_PAGES_BRANCH || "local";
const commit = (env.WORKERS_CI_COMMIT_SHA || env.CF_PAGES_COMMIT_SHA || "").slice(0, 7) || "dev";

export default defineConfig({
  plugins: [react()],
  define: {
    __BUILD_INFO__: JSON.stringify(`${branch} @ ${commit}`),
  },
  test: {
    include: ["tests/**/*.test.ts", "src/**/*.test.ts", "worker/**/*.test.ts"],
  },
});
