// P3 タスク5(F-09 前半): 保存先(Supabase)の訪問者の遺伝子の表示と、全遺伝子の詳細を読む道。
// 本物の Supabase にはつながず、偽の保存先(E2E_SUPABASE)への通信を差し替えて試す。

import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { E2E_SUPABASE, markIds, MG, open, settle } from "./helpers.js";

/** 索引(public/tags)の MG1655 の「輸送」の件数 */
const TRANSPORT = (JSON.parse(readFileSync(`public/tags/${MG}.json`, "utf8")) as { tags: Record<string, string[]> })
  .tags.transport!.length;
const VIS_ID = "3f8c2a1e-5b6d-4c7e-8f90-123456789abc";
const VISITOR = {
  id: VIS_ID,
  strain_id: MG,
  replicon_id: `${MG}:chr`,
  symbol: "visA",
  protein_name: "訪問者のテストタンパク質",
  alias: null,
  role_tags: ["輸送"],
  description: "訪問者が書いた説明",
  uniprot_id: null,
  pos_start: 1_200_000,
  pos_end: 1_201_500,
  strand: "+",
  source_note: "テストの出典",
  created_at: "2026-12-05T05:00:00+00:00",
};

/** 偽の保存先の答え: 訪問者の遺伝子の表と、全遺伝子の詳細の表 */
async function serve(
  page: Page,
  { visitors = [VISITOR] as unknown[] | "fail", fields = [] as unknown[] | "fail" } = {},
) {
  await page.route(`${E2E_SUPABASE}/**`, (route) => {
    const url = route.request().url();
    const body = url.includes("/visitor_genes") ? visitors : url.includes("/gene_annotation_fields") ? fields : [];
    return body === "fail" ? route.abort("failed") : route.fulfill({ json: body });
  });
}

const labels = (page: Page) =>
  page
    .locator(`[data-testid="gene-labels"] li[data-kind="label"][data-replicon^="${MG}:"]`)
    .evaluateAll((lis: HTMLElement[]) => lis.map((li) => li.dataset.symbols ?? ""));

test.describe("訪問者の遺伝子(F-09 前半)", () => {
  test("タグで絞ると、訪問者の遺伝子も自分のタグでほかの遺伝子と並んで出る", async ({ page }) => {
    await serve(page);
    // P5-1b: 株の視点はタグか「探す」で選ぶまで遺伝子が出ない。visA のタグは「輸送」、lacZ は「ラクトース分解」
    const { errors } = await open(page, `/?strain=${MG}&tags=transport,lactose-catabolism`, { supabase: "own" });
    await expect(page.getByTestId("map")).toHaveAttribute("data-visitors", "ok");
    await settle(page);
    await expect.poll(async () => (await markIds(page)).includes(VIS_ID)).toBe(true);
    expect(await markIds(page)).toContain("init:lacZ");
    // タグの一覧の「輸送」の件数に、訪問者の追加も入る(索引の件数 + 1)
    await page.getByTestId("tag-button").click();
    await expect(page.locator('[data-tag-id="transport"] .tag-chip-count')).toHaveText(String(TRANSPORT + 1));
    await expect(page.getByTestId("visitor-status")).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("URL(データベースの id)で開くと寄り、パネルに「訪問者の追加・未確認」・日時・出典", async ({ page }) => {
    await serve(page);
    await open(page, `/?strain=${MG}&gene=${VIS_ID}`, { supabase: "own" });
    await expect.poll(() => page.getByTestId("map").getAttribute("data-focus")).toBe(`gene:${VIS_ID}`);
    const panel = page.getByTestId("gene-panel");
    await expect(panel.locator(".gene-panel-symbol")).toHaveText("visA");
    await expect(page.getByTestId("gene-panel-origin")).toHaveText("訪問者の追加・未確認");
    await expect(panel).toContainText("追加日時");
    await expect(panel).toContainText("テストの出典");
    await expect(panel).toContainText("訪問者が書いた説明");
    await expect(page.getByTestId("uniprot-link")).toHaveCount(0);
    await expect(page.getByTestId("map-message")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`gene=${VIS_ID}$`));
  });

  test("名前で探すと、訪問者の遺伝子も候補に出る", async ({ page }) => {
    await serve(page);
    await open(page, "/", { supabase: "own" });
    await expect(page.getByTestId("map")).toHaveAttribute("data-visitors", "ok");
    await page.getByTestId("search-button").click();
    await page.getByTestId("search-input").fill("visA");
    await expect(page.locator('[data-testid="search-results"] [role="option"]', { hasText: "visA" })).toHaveCount(1);
  });

  test("保存先を読めなくても地図は動き、右下に小さく知らせる", async ({ page }) => {
    await serve(page, { visitors: "fail" });
    await open(page, `/?strain=${MG}`, { supabase: "own" });
    // 届かないときは、裏で数回やり直してから(最大 約8秒)知らせる
    await expect(page.getByTestId("visitor-status")).toHaveText("訪問者の追加を読めませんでした", { timeout: 15_000 });
    await settle(page);
    // タグで絞っても、訪問者の追加は出ない(ほかの遺伝子は出る)
    await page.getByTestId("tag-button").click();
    await page.locator('[data-tag-id="lactose-catabolism"]').click();
    await page.getByTestId("tag-close").click();
    await settle(page);
    await expect.poll(async () => (await labels(page)).join(",")).toContain("lacZ");
    expect((await labels(page)).join(",")).not.toContain("visA");
  });
});

test.describe("全遺伝子の詳細を読む道(タスク5.5 の器)", () => {
  test("周辺の遺伝子のパネル: 詳細がまだなければ「詳細はまだありません」", async ({ page }) => {
    await serve(page, { visitors: [] });
    await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
    await expect(page.getByTestId("annotation-status")).toHaveText("詳細はまだありません。");
    await expect(page.getByTestId("gene-panel-neighbor-note")).toBeVisible();
  });

  test("詳細があれば、自動収集の札・要約・原文・出典を出す", async ({ page }) => {
    const f = (field: string, value: unknown, extra = {}) => ({
      field,
      value,
      source_db: "uniprot",
      source_id: "P00561",
      source_release: "2026_04",
      retrieved_at: "2026-12-10T00:00:00Z",
      method: "verbatim",
      derived_from: null,
      check: "unchecked",
      ...extra,
    });
    await serve(page, {
      visitors: [],
      fields: [
        f("protein_name_en", "Bifunctional aspartokinase/homoserine dehydrogenase 1"),
        f("function_en", "Bifunctional aspartate kinase and homoserine dehydrogenase."),
        f("summary_ja", "テストの日本語の要約。", { source_db: "derived", method: "auto_summary", source_id: null }),
      ],
    });
    await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
    const sec = page.getByTestId("annotation");
    await expect(sec).toContainText("自動収集");
    await expect(sec).toContainText("テストの日本語の要約。");
    await expect(sec).toContainText("自動で作った要約(未確認)");
    await expect(page.getByTestId("annotation-sources")).toContainText("UniProt P00561 リリース 2026_04");
    await expect(page.getByTestId("gene-panel-neighbor-note")).toHaveCount(0);
    await sec.getByText("原文を見る").click();
    await expect(sec).toContainText("Bifunctional aspartate kinase");
  });

  test("詳細を読めなければ「詳細を読めませんでした」", async ({ page }) => {
    await serve(page, { visitors: [], fields: "fail" });
    await open(page, `/?strain=${MG}&gene=b0002`, { supabase: "own" });
    await expect(page.getByTestId("annotation-status")).toHaveText("詳細を読めませんでした。");
  });
});
