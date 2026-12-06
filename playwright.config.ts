import { defineConfig, devices } from "@playwright/test";

/** 画面のテストのビルドで使う、偽の保存先(.env の本物より優先される) */
export const E2E_SUPABASE_URL = "https://supabase.e2e.invalid";
const E2E_SUPABASE_ENV = `VITE_SUPABASE_URL=${E2E_SUPABASE_URL} VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e`;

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
      // 保存先(Supabase)は、届かない偽の住所にしてビルドする(本物にはつながない)。
      // 訪問者の遺伝子を試すテストは、この住所への通信を差し替える(e2e/visitor.acceptance.spec.ts)
      command: `${E2E_SUPABASE_ENV} npm run build && npm run preview -- --port 4173 --strictPort`,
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
