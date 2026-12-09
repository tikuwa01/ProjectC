import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// テスト専用ページ(harness/)の開発サーバー。画面のテスト(playwright.config.ts)だけが使う(DESIGN.md 4.7)。
// 配信用の vite.config.ts とは別にして、npm run build にこのページが入らないようにする。
export default defineConfig({
  root: "harness",
  plugins: [react()],
  define: { __BUILD_INFO__: JSON.stringify("harness"), __DEMO_SHAPES__: "false" },
  server: { fs: { allow: [".."] } },
});
