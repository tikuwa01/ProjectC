// 株の視点で遺伝子名を押したとき、1回目は詳細だけ(下見)、2回目でフォーカス(SPEC.md 3章・5章 F-03)。
// パソコン、スマートフォン縦、スマートフォン横の3通りで流す(playwright.config.ts)。

import { expect, type Page, test } from "@playwright/test";
import {
  bodyCenter,
  camera,
  chooseTag,
  drag,
  focus,
  type LabelInfo,
  labels,
  MG,
  open,
  press,
  settle,
} from "./helpers.js";

const SYN = "synechocystis-pcc6803";
const panel = (page: Page) => page.getByTestId("gene-panel");
const focusButton = (page: Page) => page.getByTestId("gene-panel-focus");
const symbol = (page: Page) => page.locator(".gene-panel-symbol");
/** 太字(注目中・下見中)で描いているラベルの遺伝子名。なければ null */
const focusedSymbols = (page: Page) =>
  page
    .locator('[data-testid="gene-labels"] li[data-kind="label"][data-focused="true"]')
    .evaluateAll((lis: HTMLElement[]) => lis[0]?.dataset.symbols ?? null);

/** 株の視点へ寄り、タグで遺伝子を出す(P5-1b: 株の視点はタグか「探す」で選ぶまで遺伝子が出ない) */
async function toStrain(page: Page, strain = MG, tag = "dna-replication") {
  await open(page);
  await settle(page);
  await press(page, await bodyCenter(page, strain));
  await expect.poll(() => focus(page)).toBe(`strain:${strain}`);
  await settle(page);
  await chooseTag(page, tag);
}

/** 詳細パネルが出ても隠れない所にある、1つだけの遺伝子のラベル(パソコン・横向きは右、縦長は下にパネルが出る) */
async function freeLabels(page: Page): Promise<LabelInfo[]> {
  const vp = page.viewportSize()!;
  const side = vp.width >= 768;
  const list = (await labels(page)).filter(
    (l) =>
      l.symbols.length === 1 && (side ? l.box.x + l.box.w < vp.width - 380 : l.box.y + l.box.h < vp.height * 0.55 - 20),
  );
  expect(list.length).toBeGreaterThanOrEqual(2);
  return list;
}

/** 今のラベルの位置(太字になる・戻ると、ほかのラベルとの置き方が変わって位置がずれることがある) */
async function now(page: Page, l: LabelInfo): Promise<LabelInfo> {
  await settle(page);
  const key = l.symbols.join(",");
  await expect.poll(async () => (await labels(page)).some((x) => x.symbols.join(",") === key)).toBe(true);
  return (await labels(page)).find((x) => x.symbols.join(",") === key)!;
}

test.describe("遺伝子の下見(株の視点で1回目は詳細だけ、2回目で寄る)", () => {
  test.use({ reducedMotion: "reduce" });

  test("1回目は詳細だけ出て、カメラ・URL・履歴は変わらない。同じ名前をもう一度押すと寄る", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);
    const cam = await camera(page);
    const url = page.url();
    const history = await page.evaluate(() => window.history.length);

    await press(page, l!);
    await expect(panel(page)).toBeVisible();
    await expect(symbol(page)).toHaveText(l!.symbols[0]!);
    await expect(focusButton(page)).toBeVisible();
    await settle(page);
    expect(await camera(page)).toEqual(cam);
    expect(page.url()).toBe(url);
    expect(await page.evaluate(() => window.history.length)).toBe(history);
    expect(await focus(page)).toBe(`strain:${MG}`);
    // 下見中の名前は太字(注目中と同じ扱い)
    await expect.poll(() => focusedSymbols(page)).toBe(l!.symbols[0]);

    // 2回目: 同じ名前で寄る。URL に gene が入り、履歴が1つ増える
    await press(page, await now(page, l!));
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await expect(page).toHaveURL(/&gene=/);
    await expect(focusButton(page)).toHaveCount(0);
    await expect(panel(page)).toBeVisible();
    await settle(page);
    expect((await camera(page)).k).toBeGreaterThan(cam.k * 10);

    // 「戻る」で株の視点へ
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await expect(panel(page)).toHaveCount(0);
  });

  test("「この遺伝子へ寄る」でも寄る", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);
    await press(page, await now(page, l!));
    await focusButton(page).click();
    await expect.poll(() => focus(page)).toMatch(/^gene:/);
    await expect(page).toHaveURL(/&gene=/);
  });

  test("別の名前を押すと、寄らずに下見が切り替わる", async ({ page }) => {
    await toStrain(page);
    const [a] = await freeLabels(page);
    const cam = await camera(page);
    await press(page, a!);
    await expect(symbol(page)).toHaveText(a!.symbols[0]!);
    // 下見の名前は太字になり、パネルも開くので、ほかの名前は置き直される(出なくなる名前もある)。今の名前から選ぶ
    await settle(page);
    const b = (await freeLabels(page)).find((x) => !x.focused && x.symbols[0] !== a!.symbols[0]);
    expect(b).toBeTruthy();
    await press(page, b!);
    await expect(symbol(page)).toHaveText(b!.symbols[0]!);
    await settle(page);
    expect(await focus(page)).toBe(`strain:${MG}`);
    expect(await camera(page)).toEqual(cam);
  });

  test("×・Esc・ラベルでない所を押すと、下見を閉じる(注目点は株のまま)", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);

    await press(page, await now(page, l!));
    await expect(panel(page)).toBeVisible();
    await page.getByTestId("gene-panel-close").click();
    await expect(panel(page)).toHaveCount(0);

    await press(page, await now(page, l!));
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    expect(await focus(page)).toBe(`strain:${MG}`);

    await press(page, await now(page, l!));
    await expect(panel(page)).toBeVisible();
    // 菌の体(環の内側。ラベルのない所)。タグで寄ったあとは体の中心がパネルに隠れることがあるので、
    // 名前の目盛りから環の中心へ半分ほど入った所を押す
    const t = (await now(page, l!)).tick;
    const c = l!.ringCenter;
    await press(page, { x: t.x + (c.x - t.x) * 0.5, y: t.y + (c.y - t.y) * 0.5 });
    await expect(panel(page)).toHaveCount(0);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await expect.poll(() => focusedSymbols(page)).toBeNull();
  });

  test("Esc は、タグの一覧 → 下見 → 「戻る」の順に効く", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);
    await press(page, l!);
    await expect(panel(page)).toBeVisible();
    await page.getByTestId("tag-button").click();
    await expect(page.getByTestId("tag-panel")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("tag-panel")).toHaveCount(0);
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await page.keyboard.press("Escape");
    await expect.poll(() => focus(page)).toBe("list");
  });

  test("次の菌へ移ると、下見を閉じる", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);
    await press(page, l!);
    await expect(panel(page)).toBeVisible();
    await page.getByTestId("strain-next").click();
    await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
    await expect(panel(page)).toHaveCount(0);
  });

  test("下見中にタグで絞り込んでも、下見は閉じない", async ({ page }) => {
    await toStrain(page);
    const [l] = await freeLabels(page);
    await press(page, l!);
    await expect(symbol(page)).toHaveText(l!.symbols[0]!);
    await page.getByTestId("tag-button").click();
    await page.locator('.tag-chip[data-tag="ラクトース分解"]').click();
    await page.getByTestId("tag-close").click();
    await expect(symbol(page)).toHaveText(l!.symbols[0]!);
    expect(await focus(page)).toBe(`strain:${MG}`);
  });
});

// 下見で選んだ遺伝子が詳細パネル・タグの一覧に隠れるときだけ、倍率を変えずに最小限ずらす(SPEC.md 3章)
const MARGIN = 12;
/** 詳細パネルが覆う分(src/map/GenePanel.tsx の panelInsets と同じ値) */
const panelCover = (vp: { width: number; height: number }) =>
  vp.width >= 768 ? { right: 360, bottom: 0 } : { right: 0, bottom: Math.min(vp.height * 0.45, 360) };
/** 太字(下見中)のラベル */
const previewLabel = async (page: Page) => (await labels(page)).find((l) => l.focused)!;
/** 目盛りとラベルが、見える範囲(余白つき)に入っているか */
function inside(l: LabelInfo, area: { left: number; top: number; right: number; bottom: number }) {
  const xs = [l.tick.x, l.box.x, l.box.x + l.box.w];
  const ys = [l.tick.y, l.box.y, l.box.y + l.box.h];
  return (
    Math.min(...xs) >= area.left + MARGIN - 1 &&
    Math.max(...xs) <= area.right - MARGIN + 1 &&
    Math.min(...ys) >= area.top + MARGIN - 1 &&
    Math.max(...ys) <= area.bottom - MARGIN + 1
  );
}
/** 1つだけの遺伝子のラベルで、条件に合うもの。なければ、地図を動かして探し直す */
async function findLabel(page: Page, ok: (l: LabelInfo) => boolean, pan: { dx: number; dy: number }) {
  const vp = page.viewportSize()!;
  for (let i = 0; i < 8; i++) {
    const l = (await labels(page)).find(
      (x) => x.symbols.length === 1 && x.x > 10 && x.x < vp.width - 10 && x.y > 120 && x.y < vp.height - 10 && ok(x),
    );
    if (l) return l;
    await drag(page, { x: vp.width / 2, y: vp.height / 2 }, pan.dx, pan.dy);
    await settle(page);
  }
  throw new Error("条件に合うラベルが見つからない");
}

for (const size of [
  { width: 1920, height: 1080 },
  { width: 800, height: 445 },
]) {
  test.describe(`下見で隠れるときだけ最小限ずらす(パソコン ${size.width}×${size.height})`, () => {
    test.use({ reducedMotion: "reduce", viewport: size });
    test.beforeEach(() => {
      test.skip(test.info().project.name !== "desktop", "大きさを指定するので、パソコンの設定だけで流す");
    });

    test("右のパネルに隠れる名前を押すと、倍率を変えずに左へずれて見える。注目点・URL は株のまま", async ({ page }) => {
      await toStrain(page);
      const edge = size.width - 360 - MARGIN;
      const l = await findLabel(page, (x) => Math.max(x.tick.x, x.box.x + x.box.w) > edge, {
        dx: 150,
        dy: 0,
      });
      const cam = await camera(page);
      const url = page.url();
      await press(page, l);
      await expect(panel(page)).toBeVisible();
      await settle(page);
      const after = await camera(page);
      expect(after.k).toBe(cam.k);
      expect(after.x).toBeLessThan(cam.x);
      // 最小限: 縦は動かない
      expect(after.y).toBeCloseTo(cam.y, 5);
      const now = await previewLabel(page);
      expect(now.symbols).toEqual(l.symbols);
      expect(inside(now, { left: 0, top: 0, right: size.width - 360, bottom: size.height })).toBe(true);
      // ちょうど縁に寄せた形(余分には動かさない)
      expect(Math.max(now.tick.x, now.box.x + now.box.w)).toBeGreaterThan(edge - 3);
      expect(await focus(page)).toBe(`strain:${MG}`);
      expect(page.url()).toBe(url);

      // パネルを閉じても、地図は元に戻さない
      await page.getByTestId("gene-panel-close").click();
      await settle(page);
      expect(await camera(page)).toEqual(after);
    });

    test("タグの一覧を開いたまま、一覧に隠れる名前を押すと、一覧にもパネルにも隠れない所へずれる", async ({ page }) => {
      await toStrain(page);
      await page.getByTestId("tag-button").click();
      const tag = (await page.getByTestId("tag-panel").boundingBox())!;
      const left = tag.x + tag.width;
      const l = await findLabel(page, (x) => Math.min(x.tick.x, x.box.x) < left + MARGIN && x.x > left + 4, {
        dx: -150,
        dy: 0,
      });
      const cam = await camera(page);
      await press(page, l);
      await expect(panel(page)).toBeVisible();
      await expect(page.getByTestId("tag-panel")).toBeVisible();
      await settle(page);
      const after = await camera(page);
      expect(after.k).toBe(cam.k);
      expect(after.x).toBeGreaterThan(cam.x);
      expect(inside(await previewLabel(page), { left, top: 0, right: size.width - 360, bottom: size.height })).toBe(
        true,
      );
    });
  });
}

test.describe("下見で隠れるときだけ最小限ずらす(スマートフォン縦)", () => {
  test.use({ reducedMotion: "reduce" });
  test.beforeEach(() => {
    test.skip(test.info().project.name !== "mobile", "縦長のスマートフォンだけ(下にパネルが出る)");
  });

  test("下のパネルに隠れる名前を押すと、倍率を変えずに上へずれて見える", async ({ page }) => {
    await toStrain(page);
    const vp = page.viewportSize()!;
    const edge = vp.height - panelCover(vp).bottom - MARGIN;
    const l = await findLabel(page, (x) => Math.max(x.tick.y, x.box.y + x.box.h) > edge, { dx: 0, dy: 120 });
    const cam = await camera(page);
    await press(page, l);
    await expect(panel(page)).toBeVisible();
    await settle(page);
    const after = await camera(page);
    expect(after.k).toBe(cam.k);
    expect(after.y).toBeLessThan(cam.y);
    expect(after.x).toBeCloseTo(cam.x, 5);
    expect(inside(await previewLabel(page), { left: 0, top: 0, right: vp.width, bottom: edge + MARGIN })).toBe(true);
    expect(await focus(page)).toBe(`strain:${MG}`);
  });
});
