// 菌から菌へ順番に注目を移す操作(PLAN.md P3、SPEC.md 4章・Q-14)。
// 株の視点の「‹ 前の菌」「次の菌 ›」とキーボードの ← →。順番は一覧の並び、準備中は飛ばす、端で止まる、
// 履歴は置き換える。移った先でも F-01〜F-04 が成り立つことを、2株で続けて確かめる。
// パソコン、スマートフォン縦、スマートフォン横の3通りで流す(playwright.config.ts)。

import { expect, type Page, test } from "@playwright/test";
import {
  bodyCenter,
  camera,
  drag,
  focus,
  freeArea,
  isMobile,
  labels,
  markNoReload,
  MG,
  noReloadHappened,
  open,
  press,
  pressGene,
  settle,
  showBySearch,
  waitLabel,
  zoomAt,
} from "./helpers.js";

const SYN = "synechocystis-pcc6803";
const PCC_NAME = "Synechocystis sp. PCC 6803";
const MG_NAME = "E. coli K-12 MG1655";
const BSU = "bsubtilis-168";
const BSU_NAME = "B. subtilis 168";
const SAU = "saureus-nctc8325";
const PCC7942 = "synechococcus-pcc7942";
const PCC_ACCESSIONS = ["NC_000911.1", "NC_005229.1", "NC_005232.1", "NC_005230.1", "NC_005231.1"];

const prev = (page: Page) => page.getByTestId("strain-prev");
const next = (page: Page) => page.getByTestId("strain-next");
const notesOf = (page: Page, strain: string) =>
  page.locator(`[data-testid="gene-labels"] li[data-kind="note"][data-replicon^="${strain}:"]`);

async function toMg(page: Page) {
  await press(page, await bodyCenter(page, MG));
  await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
  await settle(page);
}

async function expectAt(page: Page, strain: string) {
  await expect.poll(() => focus(page)).toBe(`strain:${strain}`);
  await expect(page).toHaveURL(new RegExp(`\\?strain=${strain}$`));
}

const historyLength = (page: Page) => page.evaluate(() => window.history.length);

test.describe("ボタンで隣の菌へ(動きを減らす設定)", () => {
  test.use({ reducedMotion: "reduce" });

  test("最後の菌(S. elongatus PCC 7942)では「次の菌」を押せない", async ({ page }) => {
    await open(page, `/?strain=${PCC7942}`);
    await settle(page);
    await expect(next(page)).toBeDisabled();
    await expect(page.getByRole("button", { name: "前の菌: S. aureus NCTC 8325" })).toBeVisible();
    // 端で押しても(押せない形なので)何も起きない
    await next(page).click({ force: true });
    await expectAt(page, PCC7942);
    // 黄色ブドウ球菌の次は PCC 7942、その前は B. subtilis 168
    await page.getByRole("button", { name: "前の菌: S. aureus NCTC 8325" }).click();
    await expectAt(page, SAU);
    await expect(page.getByRole("button", { name: "次の菌: S. elongatus PCC 7942" })).toBeVisible();
    await page.getByRole("button", { name: `前の菌: ${BSU_NAME}` }).click();
    await expectAt(page, BSU);
  });

  test("MG1655 → 次の菌 → PCC 6803。最初の菌では「前の菌」を押せない。移った先で F-01〜F-04", async ({ page }) => {
    const opened = await open(page);
    await markNoReload(page);
    // 一覧ではボタンを出さない
    await expect(page.getByTestId("strain-nav")).toHaveCount(0);
    await toMg(page);

    await expect(prev(page)).toBeDisabled();
    await expect(next(page)).toBeEnabled();
    await expect(page.getByRole("button", { name: `次の菌: ${PCC_NAME}` })).toBeVisible();
    await next(page).click();
    await expectAt(page, SYN);
    // 動きを減らす設定では、アニメーションの印が付かない
    await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/);
    await settle(page);
    await expect(prev(page)).toBeEnabled();
    await expect(page.getByRole("button", { name: `前の菌: ${MG_NAME}` })).toBeVisible();
    await expect(page.getByRole("button", { name: `次の菌: ${BSU_NAME}` })).toBeVisible();

    // F-04: プラスミドの名前が出て、「プラスミドなし」は出ない
    const notes = notesOf(page, SYN);
    await expect(notes.filter({ hasText: "プラスミドなし" })).toHaveCount(0);
    // 環の中の名前は、環が十分大きい画面だけ(SPEC.md 4章。スマートフォンでは寄ると出る)
    if (page.viewportSize()!.width >= 1000) await expect(notes).toHaveCount(4);

    // F-02: 移った先でもパン・ズームできる
    const a = freeArea(page);
    const mid = { x: a.width / 2, y: a.height / 2 };
    const c0 = await camera(page);
    // 左へずらす(右の端のプラスミドの名前が、画面の外へ出て置けなくならないように)
    await drag(page, mid, -40, 0);
    await zoomAt(page, mid, 1.5);
    await expect.poll(async () => (await camera(page)).k).toBeGreaterThan(c0.k * 1.2);
    expect(await focus(page)).toBe(`strain:${SYN}`);

    // F-01・F-03: プラスミドの遺伝子の名前を押すと遺伝子へ寄り、詳細が出る。ボタンは消える
    await zoomAt(page, mid, 1 / 1.5);
    // 株の視点は「探す」かタグで選ぶまで遺伝子が出ない(P5-1b)
    await showBySearch(page, "chrA");
    await pressGene(page, await waitLabel(page, "chrA"));
    await expect(page).toHaveURL(new RegExp(`\\?strain=${SYN}&gene=slr5038$`));
    await settle(page);
    const panel = page.getByTestId("gene-panel");
    await expect(panel).toContainText("chrA");
    await expect(panel).toContainText("pSYSM");
    await expect(page.getByTestId("strain-nav")).toHaveCount(0);
    const chrA = (await labels(page)).find((l) => l.symbols.includes("chrA"))!;
    expect(chrA.x).toBeLessThan(a.width);
    expect(chrA.y).toBeLessThan(a.height);
    // 周辺の遺伝子のファイル(「探す」は全株のファイルを読む)に、移った先の株のプラスミドの分がある
    await expect.poll(() => opened.neighborRequests.length).toBeGreaterThan(0);
    expect(PCC_ACCESSIONS.every((acc) => opened.neighborRequests.some((u) => u.includes(acc)))).toBe(true);

    expect(await noReloadHappened(page)).toBe(true);
    expect(opened.errors).toEqual([]);
  });

  test("逆向き: PCC 6803 → 前の菌 → MG1655。「この株にはプラスミドなし」が出て、gyrA へ行ける", async ({ page }) => {
    const { errors } = await open(page, `/?strain=${SYN}`);
    await settle(page);
    await prev(page).click();
    await expectAt(page, MG);
    await settle(page);
    await expect(notesOf(page, MG).filter({ hasText: "この株にはプラスミドなし" })).toHaveCount(1);
    await showBySearch(page, "gyrA");
    await pressGene(page, await waitLabel(page, "gyrA"));
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}&gene=b2231$`));
    await settle(page);
    await expect(page.getByTestId("gene-panel")).toContainText("gyrA");
    expect(errors).toEqual([]);
  });

  test("履歴は増やさない: 何度移っても、「戻る」・「‹ 一覧」・Esc は1回で一覧へ", async ({ page }) => {
    await open(page);
    for (const how of ["browser", "button", "esc"] as const) {
      await toMg(page);
      const len = await historyLength(page);
      await next(page).click();
      await expectAt(page, SYN);
      await prev(page).click();
      await expectAt(page, MG);
      await next(page).click();
      await expectAt(page, SYN);
      expect(await historyLength(page)).toBe(len);
      await expect(page.getByTestId("back")).toHaveText(/一覧/);

      if (how === "browser") await page.goBack();
      else if (how === "button") await page.getByTestId("back").click();
      else await page.keyboard.press("Escape");
      await expect.poll(() => focus(page)).toBe("list");
      await expect(page).toHaveURL(/\/$/);
      await settle(page);
    }
  });

  test("URL から PCC 6803 を開く → 前の菌 → MG1655 →「‹ 一覧」で一覧(サイトの外へは出ない)", async ({ page }) => {
    await open(page, `/?strain=${SYN}`);
    await settle(page);
    await prev(page).click();
    await expectAt(page, MG);
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe("list");
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe("動きの途中の操作(アニメーションあり)", () => {
  test.use({ reducedMotion: "no-preference" });

  test("移っている途中に「前の菌」を押すと、今の位置から MG1655 へ寄り直す", async ({ page }) => {
    await open(page);
    await toMg(page);
    const mgView = await camera(page);
    await next(page).click();
    await expect(page.getByTestId("map")).toHaveAttribute("data-animating", "true");
    await page.waitForTimeout(100);
    await prev(page).click();
    await expectAt(page, MG);
    await settle(page);
    const c = await camera(page);
    expect(Math.abs(c.k / mgView.k - 1)).toBeLessThan(0.01);
    expect(Math.abs(c.x - mgView.x)).toBeLessThan(2);
    expect(Math.abs(c.y - mgView.y)).toBeLessThan(2);
  });

  test("移っている途中にドラッグ(なぞる)すると、そこで止まる。注目点と URL は移った先のまま", async ({ page }) => {
    await open(page);
    await toMg(page);
    await next(page).click();
    await expect(page.getByTestId("map")).toHaveAttribute("data-animating", "true");
    await page.waitForTimeout(120);
    const vp = page.viewportSize()!;
    await drag(page, { x: Math.round(vp.width * 0.5), y: Math.round(vp.height * 0.6) }, 40, 0);
    await expect(page.getByTestId("map")).not.toHaveAttribute("data-animating", /.*/);
    const k1 = (await camera(page)).k;
    await page.waitForTimeout(500);
    expect((await camera(page)).k).toBe(k1);
    await expectAt(page, SYN);
  });
});

test.describe("キーボードの ← →(パソコン)", () => {
  test.use({ reducedMotion: "reduce" });
  test.skip(() => isMobile(), "キーボードはパソコンだけ");

  test("← → で移る。修飾キーつき・押しっぱなしの連続入力・一覧と遺伝子の視点では移らない", async ({ page }) => {
    await open(page);
    // 一覧では効かない
    await page.keyboard.press("ArrowRight");
    expect(await focus(page)).toBe("list");
    await toMg(page);

    await page.keyboard.press("ArrowRight");
    await expectAt(page, SYN);
    await page.keyboard.press("ArrowLeft");
    await expectAt(page, MG);
    // 端では何もしない
    await page.keyboard.press("ArrowLeft");
    await expectAt(page, MG);
    // Alt・Ctrl・⌘・Shift つきは、ブラウザに任せる(Alt+← はブラウザの「戻る」)
    for (const mod of ["Alt", "Control", "Meta", "Shift"]) {
      await page.keyboard.press(`${mod}+ArrowRight`);
      expect(await focus(page)).toBe(`strain:${MG}`);
    }

    // 押しっぱなしの連続入力(repeat)は無視する
    await page.keyboard.down("ArrowLeft"); // MG1655 は端なので、何もしない
    await next(page).click();
    await expectAt(page, SYN);
    await page.keyboard.down("ArrowLeft"); // 2回目の down は repeat
    await page.waitForTimeout(100);
    expect(await focus(page)).toBe(`strain:${SYN}`);
    await page.keyboard.up("ArrowLeft");

    // 遺伝子の視点では効かない
    await showBySearch(page, "chrA");
    await pressGene(page, await waitLabel(page, "chrA"));
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await page.keyboard.press("ArrowLeft");
    expect(await focus(page)).toMatch(/^gene:/);
  });
});
