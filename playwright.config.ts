import { defineConfig, devices } from "@playwright/test";

// ビルド結果を vite preview で配って試す(配信するものと同じものを試すため)。
export default defineConfig({
  testDir: "e2e",
  reporter: "list",
  use: {
    baseURL: "http://localhost:4173",
    trace: "off",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: "npm run build && npm run preview -- --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
