// 公開前の確かめ(docs/RELEASE_CHECKLIST.md 2節): 保存先(Supabase)が止まっている・壊れているときの動き。
// 本物にはつながず、偽の保存先(E2E_SUPABASE)の答えを、場面ごとに差し替える。
// どの場面でも、地図・初期データ・お気に入りは動き、訪問者の追加と全遺伝子の詳細だけが「読めない」と出ることを確かめる。

import { expect, type Page, type Route, test } from "@playwright/test";
import { E2E_SUPABASE, MG, open, settle } from "./helpers.js";

/** 偽の保存先の答え方 */
type Answer = (route: Route) => Promise<void> | void;

const SCENES: { name: string; answer: Answer; /** 訪問者の追加の知らせが出るまでの上限 */ wait: number }[] = [
  // 止まったプロジェクトなどで、答えが来ない(8 秒であきらめる。src/model/supabase.ts の READ_TIMEOUT_MS)
  { name: "答えが来ない", answer: () => new Promise<void>(() => {}), wait: 20_000 },
  { name: "503", answer: (r) => r.fulfill({ status: 503, body: "Service Unavailable" }), wait: 20_000 },
  {
    name: "540(止まったプロジェクト)",
    answer: (r) => r.fulfill({ status: 540, body: "Project paused" }),
    wait: 20_000,
  },
  // 無料の枠を超えて制限されたとき(Supabase の Fair Use Policy: すべての API に 402)
  { name: "402(使用量の制限)", answer: (r) => r.fulfill({ status: 402, body: "Payment Required" }), wait: 20_000 },
  {
    name: "壊れた JSON",
    answer: (r) => r.fulfill({ status: 200, contentType: "application/json", body: '[{"id": ' }),
    wait: 20_000,
  },
];

async function serve(page: Page, answer: Answer) {
  await page.route(`${E2E_SUPABASE}/**`, answer);
}

/** 地図とタグ・初期データ・お気に入りが、保存先なしで動くこと */
async function mapStillWorks(page: Page) {
  // タグで絞ると、初期データの遺伝子(lacZ)が出る
  await page.getByTestId("tag-button").click();
  await page.locator('[data-tag-id="lactose-catabolism"]').click();
  await page.getByTestId("tag-close").click();
  await settle(page);
  await expect
    .poll(() =>
      page
        .locator(`[data-testid="gene-labels"] li[data-kind="label"][data-replicon^="${MG}:"]`)
        .evaluateAll((lis: HTMLElement[]) => lis.map((li) => li.dataset.symbols ?? "").join(",")),
    )
    .toContain("lacZ");
}

test.describe("保存先が止まっている・壊れているとき(公開前の確かめ)", () => {
  for (const scene of SCENES) {
    test(`${scene.name}: 地図は動き、右下に「訪問者の追加を読めませんでした」`, async ({ page }) => {
      test.setTimeout(90_000);
      await serve(page, scene.answer);
      const t0 = Date.now();
      const { errors } = await open(page, `/?strain=${MG}`, { supabase: "own" });
      // 最初の描画は保存先を待たない
      expect(Date.now() - t0).toBeLessThan(15_000);
      await expect(page.getByTestId("visitor-status")).toHaveText("訪問者の追加を読めませんでした", {
        timeout: scene.wait,
      });
      await expect(page.getByTestId("map")).toHaveAttribute("data-visitors", "error");
      test.info().annotations.push({ type: "知らせまで", description: `${Date.now() - t0} ms` });
      await settle(page);
      await mapStillWorks(page);
      // ページの例外は出ない(コンソールのエラーは、通信の失敗の記録だけ)
      expect(errors.filter((e) => !/Failed to load resource|net::|status of 5\d\d|ERR_/i.test(e))).toEqual([]);
    });

    test(`${scene.name}: 遺伝子のパネルは開き、詳細は「読めませんでした」、☆は使える`, async ({ page }) => {
      test.setTimeout(90_000);
      await serve(page, scene.answer);
      const t0 = Date.now();
      await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
      const panel = page.getByTestId("gene-panel");
      // b0002 は初期データにない(周辺の遺伝子)。周辺の遺伝子のファイルで見つかるので、保存先が答えなくても
      // 訪問者の追加を待たずにすぐ開く(A4、2026-12-14。前は答えが来ないと 8.6 秒待った)
      await expect(panel).toBeVisible();
      test.info().annotations.push({ type: "パネルまで", description: `${Date.now() - t0} ms` });
      expect(Date.now() - t0, "パネルまでの時間").toBeLessThan(6_000);
      await expect(panel.locator(".gene-panel-symbol")).toHaveText("thrA");
      await expect(page.getByTestId("annotation-status")).toHaveText("詳細を読めませんでした。", { timeout: 20_000 });
      // お気に入り(このブラウザだけに保存。保存先とは関係ない)
      await page.getByTestId("gene-panel-star").click();
      await expect(page.getByTestId("gene-panel-star")).toHaveAttribute("aria-pressed", "true");
      const saved = await page.evaluate(() => localStorage.getItem("projectc.personal.v1") ?? "");
      expect(saved).toContain("b0002");
    });
  }

  test("答えが来なくても、初期データの遺伝子(lacZ)の URL はすぐパネルが開く", async ({ page }) => {
    await serve(page, () => new Promise<void>(() => {}));
    const t0 = Date.now();
    await open(page, `/?strain=${MG}&gene=b0344`, { supabase: "own" });
    await expect(page.getByTestId("gene-panel")).toBeVisible();
    expect(Date.now() - t0).toBeLessThan(6_000);
    await expect(page.getByTestId("gene-panel").locator(".gene-panel-symbol")).toHaveText("lacZ");
  });

  test("空(0件): 知らせは出ず、詳細は「まだありません」", async ({ page }) => {
    await serve(page, (r) => r.fulfill({ json: [] }));
    await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
    await expect(page.getByTestId("map")).toHaveAttribute("data-visitors", "ok");
    await expect(page.getByTestId("visitor-status")).toHaveCount(0);
    await expect(page.getByTestId("annotation-status")).toHaveText("詳細はまだありません。");
  });
});
