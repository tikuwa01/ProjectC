import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Cloudflare Pages はビルド時にブランチ名とコミットを環境変数で渡す。
// 画面の隅に出して、どの版のプレビューを見ているかを確かめられるようにする。
const branch = process.env.CF_PAGES_BRANCH ?? "local";
const commit = (process.env.CF_PAGES_COMMIT_SHA ?? "").slice(0, 7) || "dev";

export default defineConfig({
  plugins: [react()],
  define: {
    __BUILD_INFO__: JSON.stringify(`${branch} @ ${commit}`),
  },
  test: {
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
  },
});
