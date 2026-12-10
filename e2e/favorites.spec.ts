// お気に入り(F-11)と個人メモ(F-12)。SPEC.md 4章・5章・6章、DESIGN.md 4.8。
// 保存はこのブラウザの localStorage だけで、外へは送らない。一連の操作の間の通信を全部記録して確かめる。
// パソコンとスマートフォン縦(playwright.config.ts)で流す。320px は layout.spec.ts と同じ大きさを足して試す。

import { readFileSync } from "node:fs";
import { expect, type Page, type Request, test } from "@playwright/test";
import { labels, MG, open, settle, waitLabel } from "./helpers.js";

const KEY = "projectc.personal.v1";
/** メモに書く文字(この文字がどの通信にも出ないことを確かめる) */
const MEMO = "注目メモ QX7 実験ノート p.12";
const LACZ = "b0344";

const star = (page: Page) => page.getByTestId("gene-panel-star");
const favButton = (page: Page) => page.getByTestId("favorites-button");
const favPanel = (page: Page) => page.getByTestId("favorites-panel");

/** 通信を全部記録する(ページを開く前に呼ぶ) */
function recordRequests(page: Page): Request[] {
  const all: Request[] = [];
  page.on("request", (r) => all.push(r));
  return all;
}

/** 開いたあと、遺伝子の詳細パネルが出るまで待つ */
async function openGene(page: Page, strain: string, gene: string) {
  const opened = await open(page, `/?strain=${strain}&gene=${gene}`);
  await expect(page.getByTestId("gene-panel")).toBeVisible();
  await settle(page);
  return opened;
}

const T = "2026-12-09T01:00:00.000Z";
const fav = (strainId: string, locusTag: string, symbol = "", memo = "") => ({
  strainId,
  locusTag,
  symbol,
  addedAt: T,
  updatedAt: T,
  memo,
});

/** お気に入りを入れた状態で開く(最初の1回だけ入れる。再読み込みでは入れ直さない) */
async function seed(page: Page, items: ReturnType<typeof fav>[]) {
  await page.addInitScript(
    ([key, data]) => {
      if (!localStorage.getItem(key as string)) localStorage.setItem(key as string, JSON.stringify(data));
    },
    [KEY, { version: 1, lastExportAt: null, dirty: true, items }] as const,
  );
}

/** MG1655 の遺伝子から、環の全体に散らばる 20 個(タグの索引の locus tag を並べて等間隔に取る) */
function spreadLoci(n: number): string[] {
  const tags = (JSON.parse(readFileSync(`public/tags/${MG}.json`, "utf8")) as { tags: Record<string, string[]> }).tags;
  const loci = [...new Set(Object.values(tags).flat())].filter((l) => /^b\d{4}$/.test(l)).sort();
  return Array.from({ length: n }, (_, i) => loci[Math.floor((i * loci.length) / n)]!);
}

type Box = { x: number; y: number; w: number; h: number };
const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** 地図の上の星とバッジの矩形 */
async function favBoxes(page: Page, kind: "favorite" | "favorite-badge"): Promise<Box[]> {
  return page.locator(`[data-testid="gene-labels"] li[data-kind="${kind}"]`).evaluateAll((lis: HTMLElement[]) =>
    lis.map((li) => {
      const [x, y, w, h] = (li.dataset.box ?? "").split(",").map(Number);
      return { x: x!, y: y!, w: w!, h: h! };
    }),
  );
}

/** ラベルどうし、ラベルと星・バッジが重ならない */
async function expectNoOverlap(page: Page) {
  const ls = (await labels(page)).map((l) => l.box);
  const marks = [...(await favBoxes(page, "favorite")), ...(await favBoxes(page, "favorite-badge"))];
  const bad: string[] = [];
  ls.forEach((a, i) =>
    ls.slice(i + 1).forEach((b) => overlap(a, b) && bad.push(`label×label ${JSON.stringify([a, b])}`)),
  );
  for (const a of ls) for (const m of marks) if (overlap(a, m)) bad.push(`label×★ ${JSON.stringify([a, m])}`);
  expect(bad).toEqual([]);
}

test.describe("F-11・F-12: お気に入りと個人メモ(動きを減らす設定)", () => {
  test.use({ reducedMotion: "reduce" });

  test("☆→メモ→再読み込み→一覧の星とバッジ→株の名前→★だけ→タグ→探す→書き出し→消して読み込み。外へは何も送らない", async ({
    page,
  }) => {
    const reqs = recordRequests(page);
    const { errors } = await openGene(page, MG, LACZ);

    // 0 件: ★ ボタンは件数なし。☆ は押していない
    await expect(favButton(page)).toHaveAttribute("aria-label", "お気に入りとメモ(0 件)");
    await expect(star(page)).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByTestId("gene-memo")).toHaveCount(0);

    // ☆ を押すとお気に入りになり、メモ欄が出る
    await star(page).click();
    await expect(star(page)).toHaveAttribute("aria-pressed", "true");
    await expect(star(page)).toHaveAccessibleName("lacZ をお気に入りから外す");
    await expect(favButton(page)).toHaveAttribute("aria-label", /1 件/);
    const memo = page.getByTestId("gene-memo");
    await expect(memo).toBeVisible();
    await memo.fill(MEMO);
    await expect(page.getByTestId("gene-memo-saved")).toHaveText(/保存しました/);
    await expect(page.getByTestId("gene-memo-count")).toContainText(`${[...MEMO].length}`);
    // 2,000 文字を超えた分は入らない
    await memo.fill("あ".repeat(2100));
    await expect.poll(async () => [...(await memo.inputValue())].length).toBe(2000);
    await expect(page.getByTestId("gene-memo-saved")).toHaveText(/保存しました/);
    await memo.fill(MEMO);
    await memo.blur();
    await expect(page.getByTestId("gene-memo-saved")).toHaveText(/保存しました/);

    // 再読み込みしても残る
    await page.reload();
    await expect(page.getByTestId("gene-panel")).toBeVisible();
    await expect(star(page)).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("gene-memo")).toHaveValue(MEMO);

    // 一覧: 環の上に星、株カードに「★1」のバッジ(名前・目盛りは出さない)
    await open(page, "/");
    await settle(page);
    const list = page.locator('[data-testid="gene-labels"]');
    await expect(list.locator(`li[data-kind="favorite-badge"][data-strain="${MG}"]`)).toHaveAttribute(
      "data-text",
      "★1",
    );
    await expect(list.locator(`li[data-kind="favorite"][data-replicon="${MG}:chr"]`)).toHaveCount(1);
    await expect(list.locator('li[data-kind="label"]')).toHaveCount(0);

    // 株の視点: 絞り込みなしで、お気に入りに名前が付く
    await open(page, `/?strain=${MG}`);
    await settle(page);
    const lacZ = await waitLabel(page, "lacZ");
    expect(lacZ.text).toBe("lacZ");
    await expect(list.locator('li[data-kind="label"][data-favorite="true"]')).toHaveCount(1);

    // 「★だけ」: 「お気に入り」タグだけを選ぶ近道。もう一度で戻る
    const only = page.getByTestId("fav-only");
    await expect(only).toHaveAttribute("aria-pressed", "false");
    await only.click();
    await expect(only).toHaveAttribute("aria-pressed", "true");
    await expect(page).toHaveURL(/[?&]tags=favorites(&|$)/);
    await settle(page);
    await expect
      .poll(async () => (await labels(page)).filter((l) => l.replicon === `${MG}:chr`).map((l) => l.text))
      .toEqual([expect.stringContaining("lacZ")]);
    await only.click();
    await expect(only).toHaveAttribute("aria-pressed", "false");
    await expect(page).not.toHaveURL(/tags=/);

    // 「お気に入り」タグ: 一覧のいちばん上に件数つき。ほかのタグと AND
    await page.getByTestId("tag-button").click();
    const first = page.locator('[data-testid="tag-panel"] .tag-chip').first();
    await expect(first).toHaveAttribute("data-tag-id", "favorites");
    await expect(first).toContainText("1");
    await first.click();
    await page.locator('[data-testid="tag-panel"] [data-tag-id="lactose-catabolism"]').click();
    await page.getByTestId("tag-mode").locator('[data-mode="and"]').click();
    await expect(page).toHaveURL(/tags=favorites,lactose-catabolism/);
    await expect(page).toHaveURL(/tagmode=and/);
    await expect(page.getByTestId("tag-hit-count")).toContainText("1");
    await page.getByTestId("tag-clear").click();
    if (await page.getByTestId("tag-panel").isVisible()) await page.getByTestId("tag-close").click();
    await settle(page);

    // 探す: メモの文字で当たり、「★ メモに一致」の印。メモの本文は候補に出さない
    await page.getByTestId("search-button").click();
    await page.getByTestId("search-input").fill("QX7");
    const results = page.getByTestId("search-results");
    await expect(results.getByTestId("search-memo")).toHaveCount(1);
    await expect(results).toContainText("lacZ");
    await expect(results).not.toContainText("実験ノート");
    await page.keyboard.press("Escape");
    await page.getByTestId("search-clear").click();
    await settle(page);

    // 書き出し: ファイル(Blob)に、メモも入る
    await favButton(page).click();
    await expect(favPanel(page)).toBeVisible();
    await expect(page.getByTestId("favorites-backup")).toContainText("ブラウザのデータを消すと失われます");
    await expect(page.getByTestId("favorites-dirty")).toHaveCount(1);
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("favorites-export").click()]);
    expect(download.suggestedFilename()).toMatch(/^projectc-favorites-\d{8}\.json$/);
    const file = (await download.path())!;
    const doc = JSON.parse(readFileSync(file, "utf8")) as {
      format: string;
      items: { locusTag: string; memo: string }[];
    };
    expect(doc.format).toBe("projectc-personal");
    expect(doc.items).toEqual([expect.objectContaining({ locusTag: LACZ, memo: MEMO })]);
    await expect(page.getByTestId("favorites-dirty")).toHaveCount(0);

    // ブラウザのデータを消すと失われる → 読み込みで戻る
    await page.evaluate((k) => localStorage.removeItem(k), KEY);
    await page.reload();
    await expect(favButton(page)).toHaveAttribute("aria-label", "お気に入りとメモ(0 件)");
    await favButton(page).click();
    await expect(page.getByTestId("favorites-empty")).toBeVisible();
    await page.getByTestId("favorites-file").setInputFiles(file);
    await expect(page.getByTestId("favorites-notice")).toContainText("追加 1 件");
    await expect(favPanel(page).getByTestId("favorites-go")).toContainText("lacZ");
    await expect(favPanel(page).getByTestId("favorites-go")).toContainText("注目メモ");

    // 一覧の行から、その遺伝子へ寄る
    await favPanel(page).getByTestId("favorites-go").click();
    await expect(page.getByTestId("gene-panel")).toBeVisible();
    await expect(page.locator(".gene-panel-symbol")).toHaveText("lacZ");
    await expect(page.getByTestId("gene-memo")).toHaveValue(MEMO);

    // 通信: GET だけ。メモの文字・お気に入りの印は、どの URL にも body にも入らない
    const nonGet = reqs.filter((r) => r.method() !== "GET").map((r) => `${r.method()} ${r.url()}`);
    expect(nonGet).toEqual([]);
    const leaks = reqs
      .filter((r) => {
        const s = decodeURIComponent(r.url()) + (r.postData() ?? "");
        return s.includes("QX7") || s.includes("注目メモ") || /personal|favorite/i.test(new URL(r.url()).pathname);
      })
      .map((r) => r.url());
    expect(leaks).toEqual([]);
    // 外へ出たのは、いつもの偽の保存先(訪問者の追加・詳細を読む GET)だけ
    const foreign = reqs.filter((r) => !/^https?:\/\/localhost:4173\//.test(r.url()) && !r.url().startsWith("blob:"));
    expect(foreign.map((r) => new URL(r.url()).host).filter((h) => h !== "supabase.e2e.invalid")).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("お気に入り 0 件では、周辺の遺伝子のファイルを余計に読まない", async ({ page }) => {
    const opened = await open(page, "/");
    await settle(page);
    await page.waitForLoadState("networkidle");
    expect(opened.neighborRequests).toEqual([]);
    await expect(page.getByTestId("gene-labels").locator('li[data-kind^="favorite"]')).toHaveCount(0);
  });

  test("キーボードだけで: ☆ を Enter、★ の窓を開いて Esc で閉じるとボタンへ戻る", async ({ page }) => {
    await openGene(page, MG, LACZ);
    await star(page).focus();
    await page.keyboard.press("Enter");
    await expect(star(page)).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Tab");
    await favButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(favPanel(page)).toBeVisible();
    await expect(favButton(page)).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(favPanel(page)).toHaveCount(0);
    await expect(favButton(page)).toBeFocused();
    // 詳細パネルは Esc の順で後(お気に入りの窓が先に閉じる)
    await expect(page.getByTestId("gene-panel")).toBeVisible();
  });

  test("訪問者の追加(locus tag なし)は、まだお気に入りにできない(Q-38)", async ({ page }) => {
    const VIS_ID = "3f8c2a1e-5b6d-4c7e-8f90-123456789abc";
    await page.route("https://supabase.e2e.invalid/**", (r) =>
      r.fulfill({
        json: r.request().url().includes("/visitor_genes")
          ? [
              {
                id: VIS_ID,
                strain_id: MG,
                replicon_id: `${MG}:chr`,
                symbol: "visA",
                protein_name: null,
                alias: null,
                role_tags: ["輸送"],
                description: null,
                uniprot_id: null,
                pos_start: 1_200_000,
                pos_end: 1_201_500,
                strand: "+",
                source_note: "テストの出典",
                created_at: "2026-12-05T05:00:00+00:00",
              },
            ]
          : [],
      }),
    );
    await open(page, `/?strain=${MG}&gene=${VIS_ID}`, { supabase: "own" });
    await expect(page.getByTestId("gene-panel")).toBeVisible();
    await expect(star(page)).toHaveCount(0);
    await expect(page.getByTestId("gene-panel-star-note")).toBeVisible();
  });

  for (const vp of [
    { name: "pc", viewport: { width: 1280, height: 800 } },
    { name: "phone-320", viewport: { width: 320, height: 568 } },
  ]) {
    test(`お気に入り 20 件でも、ラベルどうし・ラベルと星・バッジが重ならない(${vp.name})`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: vp.viewport, reducedMotion: "reduce" });
      const page = await context.newPage();
      await seed(
        page,
        spreadLoci(20).map((l) => fav(MG, l)),
      );
      await open(page, "/");
      await settle(page);
      await page.waitForLoadState("networkidle");
      await settle(page);
      await expect(page.getByTestId("gene-labels").locator(`li[data-kind="favorite-badge"]`)).toHaveAttribute(
        "data-text",
        "★20",
      );
      await expect.poll(async () => (await favBoxes(page, "favorite")).length).toBe(20);
      await expectNoOverlap(page);

      await open(page, `/?strain=${MG}`);
      await settle(page);
      await page.waitForLoadState("networkidle");
      await settle(page);
      await expect.poll(async () => (await favBoxes(page, "favorite")).length).toBe(20);
      await expectNoOverlap(page);
      // 320px でも「★だけ」と ★ のボタンに届く(44px 以上は layout.spec.ts)
      await expect(page.getByTestId("fav-only")).toBeVisible();
      await expect(favButton(page)).toBeVisible();
      await context.close();
    });
  }
});
