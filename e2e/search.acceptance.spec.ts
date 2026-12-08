// 名前で探す(F-08。SPEC.md 4章・5章): 2株の初期データと周辺の遺伝子を探して、選ぶとフォーカスする。
// パソコン、スマートフォン縦・横の3通りで流す(playwright.config.ts)。

import { expect, type Page, test } from "@playwright/test";
import { bodyCenter, camera, focus, hiddenLabelSymbols, isMobile, labels, MG, open, press, settle } from "./helpers.js";

const SYN = "synechocystis-pcc6803";
const button = (page: Page) => page.getByTestId("search-button");
const input = (page: Page) => page.getByTestId("search-input");
const options = (page: Page) => page.locator('[data-testid="search-results"] .search-option');
const symbol = (page: Page) => page.locator(".gene-panel-symbol");

async function type(page: Page, text: string) {
  if (!(await input(page).isVisible())) await button(page).click();
  await input(page).fill(text);
}
/** 候補の行(遺伝子名と、場所の文字) */
async function rows(page: Page) {
  return options(page).evaluateAll((lis: HTMLElement[]) =>
    lis.map((li) => ({
      symbol: li.querySelector(".search-symbol")?.textContent ?? "",
      secondary: li.querySelector(".search-secondary")?.textContent ?? "",
      place: li.querySelector(".search-place")?.textContent ?? "",
      origin: li.dataset.origin ?? "",
    })),
  );
}
async function pick(page: Page, sym: string, place?: RegExp) {
  const list = await rows(page);
  const i = list.findIndex((r) => r.symbol === sym && (!place || place.test(r.place)));
  expect(i, `${sym} の候補がある`).toBeGreaterThanOrEqual(0);
  await options(page).nth(i).click();
}

test.describe("F-08: 名前で探す", () => {
  test.use({ reducedMotion: "reduce" });

  test("1文字ずつ打っても、前の文字が消えない(2026-12-05 のバグ: 1文字ごとに全部選び直していた)", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await button(page).click();
    await input(page).pressSequentially("dna", { delay: 80 });
    await expect(input(page)).toHaveValue("dna");
    // 閉じて札から開き直すと、文字が選ばれた状態になり、打てば置き換わる(開いたときだけ選ぶ)
    await page.keyboard.press("Escape");
    await page.getByTestId("search-button").click();
    await input(page).pressSequentially("gyr", { delay: 80 });
    await expect(input(page)).toHaveValue("gyr");
  });

  test("一覧から: 小文字の lacz で lacZ が先頭に出て、選ぶとフォーカス。「戻る」で一覧へ", async ({ page }) => {
    await open(page);
    await settle(page);
    await type(page, "lacz");
    await expect.poll(async () => (await rows(page))[0]?.symbol).toBe("lacZ");
    const first = (await rows(page))[0]!;
    expect(first.place).toMatch(/MG1655・染色体/);
    expect(first.secondary).toContain("β-ガラクトシダーゼ");
    await options(page).first().click();
    await expect(page.getByTestId("search-popup")).toHaveCount(0);
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}&gene=b0344$`));
    await expect(symbol(page)).toHaveText("lacZ");
    await page.goBack();
    await expect.poll(() => focus(page)).toBe("list");
  });

  test("5株にある recA は5行。PCC 6803 の方を選ぶと、その株の遺伝子へ寄る", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await type(page, "recA");
    await expect.poll(async () => (await rows(page)).filter((r) => r.symbol === "recA").length).toBe(5);
    await pick(page, "recA", /PCC 6803/);
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${SYN}&gene=`));
    await expect(symbol(page)).toHaveText("recA");
  });

  test("別名・タンパク質名・UniProt ID・番号でも見つかる", async ({ page }) => {
    await open(page);
    await settle(page);
    for (const [q, sym] of [
      ["groEL", "groL"],
      ["DNAジャイレース", "gyrA"],
      ["P0AES4", "gyrA"],
      ["b2231", "gyrA"],
      ["ｇｙｒＡ", "gyrA"],
    ] as const) {
      await type(page, q);
      await expect.poll(async () => (await rows(page)).map((r) => r.symbol), q).toContain(sym);
    }
    await type(page, "zzzzzz");
    await expect(page.getByTestId("search-status")).toContainText("見つかりませんでした");
  });

  test("周辺の遺伝子(thrA)も見つかり、選ぶと小さいパネル。URL で開き直せる", async ({ page }) => {
    await open(page);
    await settle(page);
    await type(page, "thrA");
    await expect.poll(async () => (await rows(page)).find((r) => r.symbol === "thrA")?.origin).toBe("neighbor");
    expect((await rows(page)).find((r) => r.symbol === "thrA")!.secondary).toBe("周辺の遺伝子");
    await pick(page, "thrA");
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}&gene=b0002$`));
    await expect(symbol(page)).toHaveText("thrA");
    await expect(page.getByTestId("gene-panel-neighbor-note")).toBeVisible();
    await expect(page.getByTestId("uniprot-link")).toHaveCount(0);

    // URL から開いても(初期データにないので、周辺の遺伝子のファイルを読んでから)寄る
    await page.reload();
    await expect.poll(() => focus(page)).toBe("gene:ncbi:b0002");
    await expect(symbol(page)).toHaveText("thrA");
    await expect(page.getByTestId("map-message")).toHaveCount(0);
  });

  test("遺伝子の視点で、灰色の名前を押すとその遺伝子へ移る", async ({ page }) => {
    await open(page, `/?strain=${MG}&gene=b2231`);
    await settle(page);
    const vp = page.viewportSize()!;
    const free = vp.width >= 768 ? vp.width - 360 : vp.width;
    const bottom = vp.width >= 768 ? vp.height - 20 : vp.height - Math.min(vp.height * 0.45, 360) - 20;
    const find = async () =>
      (
        await page.locator('[data-testid="gene-labels"] li[data-origin="neighbor"]').evaluateAll((lis: HTMLElement[]) =>
          lis.map((li) => {
            const [x, y, w, h] = (li.dataset.box ?? "").split(",").map(Number);
            return { sym: li.dataset.symbols ?? "", x: x! + w! / 2, y: y! + h! / 2 };
          }),
        )
      ).find((g) => g.x > 20 && g.x < free - 20 && g.y > 120 && g.y < bottom);
    // 周辺の遺伝子のファイルを読み終えるまで待つ
    await expect.poll(async () => !!(await find()), { message: "押せる灰色の名前がある" }).toBe(true);
    const target = await find();
    await press(page, target!);
    await expect.poll(() => focus(page)).toMatch(/^gene:ncbi:/);
    await expect(symbol(page)).toHaveText(target!.sym.split(",")[0]!);
    await expect(page).toHaveURL(/&gene=b\d+$/);
  });

  test("キーボード: ↓ と Enter で選ぶ。Esc は窓を先に閉じる。パソコンは「/」で開く", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    if (!isMobile(page)) {
      await page.keyboard.press("/");
      await expect(input(page)).toBeFocused();
    } else {
      await button(page).click();
    }
    await input(page).fill("lac");
    await expect.poll(async () => (await rows(page)).length).toBeGreaterThan(1);
    const second = (await rows(page))[1]!.symbol;
    await input(page).press("ArrowDown");
    await input(page).press("Enter");
    await expect(symbol(page)).toHaveText(second);

    await button(page).click();
    await expect(input(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("search-popup")).toHaveCount(0);
    // 窓だけ閉じて、注目点はそのまま
    expect(await focus(page)).toMatch(/^gene:/);
  });

  test("外を押すと閉じる。株の視点でも、選ぶと下見を挟まずに寄る", async ({ page }) => {
    await open(page);
    await settle(page);
    await press(page, await bodyCenter(page, MG));
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await settle(page);
    await type(page, "zzz");
    const vp = page.viewportSize()!;
    await press(page, { x: vp.width / 2, y: vp.height - 8 });
    await expect(page.getByTestId("search-popup")).toHaveCount(0);
    await type(page, "ftsZ");
    await pick(page, "ftsZ");
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await expect(page.getByTestId("gene-panel-focus")).toHaveCount(0);
  });

  test("表示名・タグの絞り込みのままでも動く(F-05・F-06)", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await page.getByTestId("display-button").click();
    await page.locator('.display-option[data-mode="alias"]').click();
    await page.getByTestId("tag-button").click();
    await page.locator('.tag-chip[data-tag="DNA複製"]').click();
    await page.getByTestId("tag-close").click();
    await type(page, "lacZ");
    // 通称にしているので、候補の2つ目の名前も通称
    await expect.poll(async () => (await rows(page))[0]?.secondary).toContain("β-gal");
    await options(page).first().click();
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await settle(page);
    // lacZ はタグのヒットでないが、注目しているので出る
    await expect
      .poll(() =>
        page
          .locator('[data-testid="gene-labels"] li[data-focused="true"]')
          .evaluateAll((lis: HTMLElement[]) => lis.map((l) => l.dataset.symbols)),
      )
      .toContainEqual(expect.stringContaining("lacZ"));
  });
});

/** 地図の上のラベルに出ている遺伝子名(まとまりは中の全部) */
/**
 * 地図に描いたヒットの遺伝子名: 置いた名前と、置けなくて出さなかった名前(読み上げ用の一覧)。小さい画面では
 * ヒットが多いと名前の一部を出さない(P5-1b。SPEC.md 4章「地図の上のラベル」)ので、両方を見る
 */
const mapSymbols = async (page: Page) => [
  ...(await labels(page)).flatMap((l) => l.symbols),
  ...(await hiddenLabelSymbols(page)),
];
const NUMBERED = /[①-⑳]/;

test.describe("F-08: 探す文字は、タグと並ぶ残る絞り込み", () => {
  test.use({ reducedMotion: "reduce" });
  const chip = (page: Page) => page.getByTestId("search-chip");
  const lacTags = async (page: Page) => {
    await page.getByTestId("tag-button").click();
    await page.locator('.tag-chip[data-tag="DNA複製"]').click();
    await page.getByTestId("tag-close").click();
    await settle(page);
  };

  test("lac と打つと、地図は当てはまるもの(この菌の分)だけ。空にすると元に戻る。入力中は地図・URL・注目点が変わらない", async ({
    page,
  }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    const before = (await mapSymbols(page)).sort();
    const cam = await camera(page);
    await type(page, "lac");
    await expect(page.getByTestId("search-status")).not.toContainText("読み込み中");
    const here = (await rows(page)).filter((r) => /MG1655/.test(r.place)).map((r) => r.symbol);
    expect(here).toEqual(expect.arrayContaining(["lacZ", "lacY", "lacI"]));
    await expect.poll(async () => (await mapSymbols(page)).sort()).toEqual(here.sort());
    // タグと同じく番号が付く
    expect((await labels(page)).some((l) => NUMBERED.test(l.text))).toBe(true);
    expect(await camera(page)).toEqual(cam);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    await input(page).fill("");
    await expect.poll(async () => (await mapSymbols(page)).sort()).toEqual(before);
  });

  test("dna: Esc で閉じても残り、札が出る。札の文字で開き直せ、× で元に戻る。再読み込みで消える", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    const before = (await mapSymbols(page)).sort();
    await type(page, "dna");
    await expect(page.getByTestId("search-status")).not.toContainText("読み込み中");
    await expect.poll(async () => (await mapSymbols(page)).includes("dnaA")).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("search-popup")).toHaveCount(0);
    await expect(chip(page)).toBeVisible();
    await expect(page.getByTestId("search-chip-query")).toHaveText("dna");
    await settle(page);
    const kept = await mapSymbols(page);
    expect(kept).toContain("dnaA");
    expect(kept).not.toContain("lacZ");
    // 札の文字を押すと、その文字のまま開く
    await page.getByTestId("search-button").click();
    await expect(input(page)).toHaveValue("dna");
    await page.keyboard.press("Escape");
    // × で解除
    await page.getByTestId("search-clear").click();
    await expect(chip(page)).toHaveCount(0);
    await settle(page);
    await expect.poll(async () => (await mapSymbols(page)).sort()).toEqual(before);
    // 再読み込みで消える(URL に入れない)
    await type(page, "dna");
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));
    await page.reload();
    await settle(page);
    await expect(chip(page)).toHaveCount(0);
  });

  test("タグ「DNA複製」と gyr: 両方に当てはまるもの(gyrA)だけ。タグの外の候補(gyrB)には印", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await lacTags(page);
    expect(await mapSymbols(page)).toEqual(expect.arrayContaining(["dnaA", "gyrA"]));
    await type(page, "gyr");
    await expect(page.getByTestId("search-status")).not.toContainText("読み込み中");
    await expect.poll(() => mapSymbols(page)).toEqual(["gyrA"]);
    // 番号は残ったヒットの中で振り直す(①だけ)
    expect((await labels(page)).map((l) => l.text)).toEqual([expect.stringMatching(/^① /)]);
    // 周辺の遺伝子の gyrB はタグを持たないので、候補の行に「タグの外」
    const gyrB = options(page).filter({ has: page.locator(".search-symbol", { hasText: /^gyrB$/ }) });
    await expect(gyrB.first().getByTestId("search-outside")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(chip(page)).toBeVisible();
    await expect(page.getByTestId("tag-button")).toContainText("ヒット");
  });

  test("候補を選んで寄っても残る。「戻る」・次の菌でも残り、当てはまらない株では「該当なし」", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await type(page, "lac");
    await expect(page.getByTestId("search-status")).not.toContainText("読み込み中");
    await pick(page, "lacZ");
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await expect(chip(page)).toBeVisible();
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await expect(chip(page)).toBeVisible();
    await page.getByTestId("strain-next").click();
    await expect.poll(() => focus(page)).toMatch(/^strain:synechocystis/);
    await expect(page.getByTestId("map-message")).toContainText("該当なし");
    await expect(chip(page)).toBeVisible();
  });

  test("b(200件超): 地図に出さず、知らせと「それでも表示する」。閉じても知らせは残り、押すと全部出る", async ({
    page,
  }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await type(page, "b");
    // 多すぎるときは、状態の行の代わりに知らせが出る(周辺の遺伝子を読み終えてから)
    await expect(page.getByTestId("search-too-many-status")).toContainText("多すぎて表示できません");
    await expect.poll(async () => (await labels(page)).length).toBe(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("search-too-many")).toBeVisible();
    await expect(page.getByTestId("search-chip")).toContainText("b");
    await page.getByTestId("search-force-map").click();
    await expect(page.getByTestId("search-too-many")).toHaveCount(0);
    await expect.poll(async () => (await labels(page)).length).toBeGreaterThan(0);
    // 文字を変えると、また判定し直す
    await page.getByTestId("search-button").click();
    await input(page).fill("s");
    await expect(page.getByTestId("search-too-many-status")).toBeVisible();
  });

  test("周辺の遺伝子(recR)は、株の視点でも灰色の名前で出る。ほかの菌だけのとき(psbA)は「この菌 0 件」", async ({
    page,
  }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await type(page, "recR");
    await expect
      .poll(async () => (await labels(page)).find((l) => l.symbols.includes("recR"))?.origin)
      .toBe("neighbor");
    const cam = await camera(page);
    await input(page).fill("psbA");
    await expect(page.getByTestId("search-status")).toContainText("この菌 0 件");
    expect(await camera(page)).toEqual(cam);
  });

  test("↓ で選んでいる候補は、地図でも目立つ", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await type(page, "lac");
    await expect(page.getByTestId("search-status")).not.toContainText("読み込み中");
    await expect.poll(async () => (await rows(page)).length).toBeGreaterThan(1);
    const active = () =>
      page
        .locator('[data-testid="gene-labels"] li[data-active="true"]')
        .evaluateAll((lis: HTMLElement[]) => lis.map((l) => l.dataset.symbols ?? ""));
    await expect.poll(active).toEqual([expect.stringContaining((await rows(page))[0]!.symbol)]);
    await input(page).press("ArrowDown");
    await expect.poll(active).toEqual([expect.stringContaining((await rows(page))[1]!.symbol)]);
  });
});

test.describe("F-08: 寄り終えたら輪が1回広がる(アニメーションあり)", () => {
  test.use({ reducedMotion: "no-preference" });

  test("輪は寄り終えてから出て、約 0.8秒で消える", async ({ page }) => {
    await open(page);
    await settle(page);
    await type(page, "gyrA");
    await expect.poll(async () => (await rows(page)).length).toBeGreaterThan(0);
    await pick(page, "gyrA", /MG1655/);
    await expect(page.getByTestId("map")).toHaveAttribute("data-pulse", /.+/, { timeout: 5000 });
    await expect(page.getByTestId("map")).not.toHaveAttribute("data-pulse", /.*/, { timeout: 3000 });
  });
});
