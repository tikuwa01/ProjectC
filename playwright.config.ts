import { defineConfig, devices } from "@playwright/test";

// ビルド結果を vite preview で配って試す(配信するものと同じものを試すため)。
// テスト専用ページだけは、別の開発サーバー(4175)で開く。
export default defineConfig({
  testDir: "e2e",
  // 性能の測定(e2e/perf.spec.ts)は時間が機械によって変わるので、いつもの画面のテストには入れない(npm run perf)
  testIgnore: /perf\.spec\.ts/,
  reporter: "list",
  use: {
    baseURL: "http://localhost:4173",
    trace: "off",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
    // P2 の受け入れ確認(T7)は、スマートフォンの横向きでも流す
    { name: "mobile-landscape", use: { ...devices["Pixel 7 landscape"] }, testMatch: /acceptance\.spec\.ts/ },
  ],
  webServer: [
    {
      command: "npm run build && npm run preview -- --port 4173 --strictPort",
      url: "http://localhost:4173",
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      // テスト専用ページ(架空のプラスミド。DESIGN.md 4.7)。配信用のビルドには入らないので、開発サーバーで開く。
      command: "npx vite --config vite.harness.config.ts --port 4175 --strictPort",
      url: "http://localhost:4175/plasmids.html",
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
