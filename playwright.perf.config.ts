import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// 性能の測定(docs/PERFORMANCE.md、SPEC.md 6章)。`npm run perf` で流す。
// いつもの画面のテストと同じサーバー(ビルド結果の配信と、テスト専用ページの開発サーバー)を使う。
// 時間は機械によって変わるので、1つずつ順に流す(workers: 1)。
export default defineConfig({
  ...base,
  testIgnore: undefined,
  testMatch: /perf\.spec\.ts/,
  workers: 1,
  timeout: 120_000,
  projects: [{ name: "perf", use: { ...devices["Desktop Chrome"] } }],
});
