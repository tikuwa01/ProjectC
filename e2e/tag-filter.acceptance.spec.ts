// 役割タグの絞り込み(F-05。PLAN.md P3 タスク1、SPEC.md 4章・5章、DESIGN.md 4.6.3〜4.6.5)。
// 受け入れ基準: 該当する遺伝子だけが残り、ゲノム上の並び順と、隣り合う遺伝子どうしの距離が分かる。
// あわせて、絞り込み中でも F-01〜F-04 と菌から菌へ(Q-14)が成り立つことを、2株で確かめる。
// パソコン、スマートフォン縦、スマートフォン横の3通りで流す(playwright.config.ts)。

import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { bodyCenter, camera, focus, labels, MG, open, press, pressGene, settle, waitLabel } from "./helpers.js";

const SYN = "synechocystis-pcc6803";
const MG_CHR = `${MG}:chr`;

const tagButton = (page: Page) => page.getByTestId("tag-button");
const panel = (page: Page) => page.getByTestId("tag-panel");
const chip = (page: Page, tag: string) => page.locator(`.tag-chip[data-tag="${tag}"]`);
const notes = (page: Page, kind: string, replicon: string) =>
  page.locator(`[data-testid="gene-labels"] li[data-kind="${kind}"][data-replicon="${replicon}"]`);

/** 一覧を開いて、株へ寄る */
async function toStrain(page: Page, strain: string) {
  await press(page, await bodyCenter(page, strain));
  await expect.poll(() => focus(page)).toBe(`strain:${strain}`);
  await settle(page);
}

/** タグを選んで、一覧を閉じる */
async function choose(page: Page, ...tags: string[]) {
  if (!(await panel(page).isVisible())) await tagButton(page).click();
  for (const t of tags) await chip(page, t).click();
  await page.getByTestId("tag-close").click();
  await expect(panel(page)).toHaveCount(0);
  await settle(page);
}

/** その環のラベルの文字 */
async function labelTexts(page: Page, replicon: string) {
  return (await labels(page)).filter((l) => l.replicon === replicon).map((l) => l.text);
}

test.describe("F-05: 役割タグで絞り込む(動きを減らす設定)", () => {
  test.use({ reducedMotion: "reduce" });

  test("一覧ではタグを出さない。株の視点ではタグが件数つきで、件数の多い順に並ぶ", async ({ page }) => {
    const { errors } = await open(page);
    await expect(tagButton(page)).toHaveCount(0);
    await toStrain(page, MG);
    await expect(tagButton(page)).toHaveText("タグ");
    await tagButton(page).click();
    await expect(panel(page)).toBeVisible();
    const counts = await page.locator(".tag-chip .tag-chip-count").allTextContents();
    expect(counts.length).toBeGreaterThan(10);
    const nums = counts.map(Number);
    expect([...nums].sort((a, b) => b - a)).toEqual(nums);
    await expect(chip(page, "ラクトース分解")).toContainText("3");
    // 原点の印は、絞り込みに関係なくいつも出る
    await expect(notes(page, "origin", MG_CHR)).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test("MG1655「ラクトース分解」: ヒット3個だけが並び順の番号つきで残り、そこへ寄る。注目点と URL は変わらない", async ({
    page,
  }) => {
    const { errors } = await open(page);
    await toStrain(page, MG);
    const before = await camera(page);
    await choose(page, "ラクトース分解");
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 3");
    expect(await labelTexts(page, MG_CHR)).toEqual(["① lacY", "② lacZ", "③ lacI"]);
    // 周辺の遺伝子(灰色)は出さない
    expect((await labels(page)).filter((l) => l.origin === "neighbor")).toEqual([]);
    expect((await camera(page)).k).toBeGreaterThan(before.k * 50);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await expect(page).toHaveURL(new RegExp(`\\?strain=${MG}$`));

    // 解除すると元に戻る(株の視点へ。一覧が開いているので、一覧に隠れない範囲の株の視点)
    await tagButton(page).click();
    await page.getByTestId("tag-clear").click();
    await page.getByTestId("tag-close").click();
    await settle(page);
    expect((await camera(page)).k).toBeLessThanOrEqual(before.k * 1.01);
    expect((await camera(page)).k).toBeGreaterThan(before.k * 0.4);
    expect(await labelTexts(page, MG_CHR)).not.toContain("① lacY");
    await expect(tagButton(page)).toHaveText("タグ");
    expect(errors).toEqual([]);
  });

  test("距離: 「DNA複製」の3個の間に、原点をまたぐ区間も含めて3つの距離が出る。2つ選ぶと「または」", async ({
    page,
  }) => {
    await open(page);
    await toStrain(page, MG);
    await choose(page, "DNA複製");
    expect(await labelTexts(page, MG_CHR)).toEqual(["① dnaE", "② gyrA", "③ dnaA"]);
    const d = notes(page, "distance", MG_CHR);
    await expect(d).toHaveCount(3);
    for (const t of await d.allTextContents()) expect(t).toMatch(/^(≈ )?[\d.]+ (bp|kbp|Mbp)$/);

    await choose(page, "ラクトース分解");
    await expect(tagButton(page)).toHaveText("タグ 2・ヒット 6");
    await tagButton(page).click();
    await expect(page.getByTestId("tag-hit-count")).toHaveText("ヒット 6 個");
  });

  test("PCC 6803: 「光合成」は染色体の5個(広いので株の視点)、「DNA修復」は染色体とプラスミドにまたがるので株の視点", async ({
    page,
  }) => {
    const { errors } = await open(page);
    await toStrain(page, SYN);
    const strainView = await camera(page);
    await choose(page, "光合成");
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 5");
    const texts = await labelTexts(page, `${SYN}:chr`);
    expect(texts.join(" ")).toMatch(/①.*②.*③.*④.*⑤/);
    expect(Math.abs((await camera(page)).k / strainView.k - 1)).toBeLessThan(0.01);

    await tagButton(page).click();
    await chip(page, "光合成").click();
    await choose(page, "DNA修復");
    expect(await labelTexts(page, `${SYN}:chr`)).toEqual(["① recA"]);
    expect(await labelTexts(page, `${SYN}:pSYSA`)).toEqual(["① recD2"]);
    expect(Math.abs((await camera(page)).k / strainView.k - 1)).toBeLessThan(0.01);
    expect(errors).toEqual([]);
  });

  test("絞り込み中でも F-03(遺伝子を押すと詳細)・F-04(プラスミドなし)が成り立つ。注目している遺伝子はヒットでなくても残る", async ({
    page,
  }) => {
    await open(page);
    await toStrain(page, MG);
    await choose(page, "DNA複製");
    await expect(notes(page, "note", `${MG}:plasmid`)).toHaveText(["この株にはプラスミドなし"]);
    await pressGene(page, await waitLabel(page, (s) => s.length === 1 && s[0] === "gyrA"));
    await expect(page).toHaveURL(/gene=b2231$/);
    await settle(page);
    await expect(page.getByTestId("gene-panel")).toContainText("gyrA");

    // 遺伝子の視点でタグを変えても、カメラは動かず、見ている遺伝子は残る(番号なし)
    const k = (await camera(page)).k;
    await tagButton(page).click();
    await chip(page, "DNA複製").click();
    await chip(page, "ラクトース分解").click();
    await page.getByTestId("tag-close").click();
    await settle(page);
    expect((await camera(page)).k).toBe(k);
    expect(await labelTexts(page, MG_CHR)).toContain("gyrA");
    await expect(page.getByTestId("gene-panel")).toContainText("gyrA");
  });

  test("Esc は、まずタグの一覧を閉じる。もう一度で「戻る」", async ({ page }) => {
    await open(page);
    await toStrain(page, MG);
    await tagButton(page).click();
    await page.keyboard.press("Escape");
    await expect(panel(page)).toHaveCount(0);
    expect(await focus(page)).toBe(`strain:${MG}`);
    await page.keyboard.press("Escape");
    await expect.poll(() => focus(page)).toBe("list");
  });

  test("絞り込みは、菌から菌へ移っても「戻る」でも残る。ヒットのない株では「該当なし」", async ({ page }) => {
    await open(page);
    await toStrain(page, MG);
    await choose(page, "ラクトース分解");
    await page.getByTestId("strain-next").click();
    await expect.poll(() => focus(page)).toBe(`strain:${SYN}`);
    await expect(page.getByRole("status")).toContainText("該当なし");
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 0");
    // 選んだタグは、移った先の一覧にも件数 0 で残り、外せる
    await tagButton(page).click();
    await expect(chip(page, "ラクトース分解")).toContainText("0");
    await expect(chip(page, "ラクトース分解")).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("tag-close").click();

    await page.getByTestId("strain-prev").click();
    await expect.poll(() => focus(page)).toBe(`strain:${MG}`);
    await settle(page);
    // 移った先は株の視点(SPEC.md 4章の Q-14 のまま)。3個は近いので「①〜③ lac ×3」にまとまる
    expect(await labelTexts(page, MG_CHR)).toEqual(["①〜③ lac ×3"]);
    await page.getByTestId("back").click();
    await expect.poll(() => focus(page)).toBe("list");
    await settle(page);
    await toStrain(page, MG);
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 3");
  });
});

/** DNA 分子の id → 長さ(data/strains.json) */
const LENGTH = new Map(
  (
    JSON.parse(readFileSync("data/strains.json", "utf8")).strains as {
      replicons: { id: string; length: number | null }[];
    }[]
  ).flatMap((st) => st.replicons.map((r) => [r.id, r.length ?? 0] as const)),
);

/** 株の環(画面上の中心と半径)。DNA 分子の id → 環 */
async function ringsOf(page: Page, strain: string) {
  const list = await page
    .locator(`li[data-strain="${strain}"]`)
    .evaluate((li: HTMLElement) => (li.dataset.rings ?? "").split(";").map((p) => p.split(",")));
  return new Map(list.map(([id, x, y, r]) => [id!, { cx: Number(x), cy: Number(y), r: Number(r) }]));
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/**
 * ヒット(番号つきのラベル)の名前の箱と目盛りの位置が、すべて画面の中にあり、タグの一覧と重ならないか。
 * 合わないものを文字で返す(空なら合格)
 */
async function hiddenHits(page: Page, strain: string): Promise<string[]> {
  const vp = page.viewportSize()!;
  const panelBox = (await panel(page).count()) ? await panel(page).boundingBox() : null;
  const p = panelBox ? { x: panelBox.x, y: panelBox.y, w: panelBox.width, h: panelBox.height } : null;
  const rings = await ringsOf(page, strain);
  const problems: string[] = [];
  const hits = (await labels(page)).filter((l) => l.replicon.startsWith(`${strain}:`) && /^[①-⑳]/.test(l.text));
  if (hits.length === 0) problems.push("ヒットのラベルがない");
  for (const l of hits) {
    const box = { x: l.box.x, y: l.box.y, w: l.box.w, h: l.box.h };
    const ring = rings.get(l.replicon)!;
    const len = LENGTH.get(l.replicon)!;
    const ticks = l.starts.map((start) => {
      const a = ((start - 1) / len) * 2 * Math.PI;
      return { x: ring.cx + ring.r * Math.sin(a), y: ring.cy - ring.r * Math.cos(a), w: 1, h: 1 };
    });
    for (const [what, b] of [["名前", box] as const, ...ticks.map((t) => ["目盛り", t] as const)]) {
      if (b.x < 0 || b.y < 0 || b.x + b.w > vp.width || b.y + b.h > vp.height)
        problems.push(`${l.text} の${what}が画面の外`);
      if (p && overlaps(b, p)) problems.push(`${l.text} の${what}がタグの一覧に隠れる`);
    }
  }
  return problems;
}

/** 画面の大きさはテストで決めるので、パソコンの設定だけで流す */
function desktopOnly() {
  test.skip(test.info().project.name !== "desktop", "大きさを指定するので、パソコンの設定だけで流す");
}

/** 小さい窓・スマートフォン縦横・縦に細長い窓(SPEC.md 5章 F-05「小さい窓でもヒットがタグの一覧に隠れない」) */
const SIZES = [
  { name: "パソコンの小さい窓", width: 800, height: 445 },
  { name: "スマートフォン縦", width: 412, height: 839 },
  { name: "スマートフォン横", width: 812, height: 375 },
  { name: "小さいスマートフォン横", width: 667, height: 375 },
  { name: "縦に細長い窓", width: 500, height: 900 },
];
const CASES = [
  { strain: MG, tag: "DNA複製" },
  { strain: MG, tag: "ラクトース分解" },
  { strain: SYN, tag: "光合成" },
  { strain: SYN, tag: "DNA修復" },
];

for (const size of SIZES) {
  test.describe(`F-05: 小さい窓でもヒットがタグの一覧に隠れない(${size.name} ${size.width}×${size.height})`, () => {
    test.use({ reducedMotion: "reduce", viewport: { width: size.width, height: size.height } });
    test.beforeEach(desktopOnly);

    for (const c of CASES) {
      test(`${c.strain === MG ? "MG1655" : "PCC 6803"}「${c.tag}」を、一覧を開いたまま選ぶ`, async ({ page }) => {
        const { errors } = await open(page, `/?strain=${c.strain}`);
        await settle(page);
        await tagButton(page).click();
        await expect(panel(page)).toBeVisible();
        // 一覧を開いただけでは、カメラは動かない
        const before = await camera(page);
        await settle(page);
        expect(await camera(page)).toEqual(before);
        await chip(page, c.tag).click();
        await settle(page);
        await expect(panel(page)).toBeVisible();
        expect(await hiddenHits(page, c.strain)).toEqual([]);
        expect(errors).toEqual([]);
      });
    }
  });
}

test.describe("F-05: とても小さい縦長の窓(360×400)では、タグを選ぶと一覧を閉じる", () => {
  test.use({ reducedMotion: "reduce", viewport: { width: 360, height: 400 } });
  test.beforeEach(desktopOnly);

  test("選ぶと一覧が閉じ、ヒットが画面の中に収まる", async ({ page }) => {
    await open(page, `/?strain=${MG}`);
    await settle(page);
    await tagButton(page).click();
    await chip(page, "DNA複製").click();
    await expect(panel(page)).toHaveCount(0);
    await settle(page);
    await expect(tagButton(page)).toHaveText("タグ 1・ヒット 3");
    expect(await hiddenHits(page, MG)).toEqual([]);
  });
});

/** 案C(SPEC.md 4章、Q-19): 一覧の幅は画面の幅の 22%、ただし最大 280px */
for (const [width, height] of [
  [1920, 1080],
  [1366, 768],
  [1200, 800],
  [800, 445],
  [812, 375],
] as const) {
  test.describe(`Q-19: 一覧の比が一定で、最大 280px(${width}×${height})`, () => {
    test.use({ reducedMotion: "reduce", viewport: { width, height } });
    test.beforeEach(desktopOnly);

    test("一覧の幅は min(画面の幅の 22%, 280px)", async ({ page }) => {
      await open(page, `/?strain=${MG}`);
      await settle(page);
      await tagButton(page).click();
      const box = (await panel(page).boundingBox())!;
      expect(box.width).toBeCloseTo(Math.min(width * 0.22, 280), 0);
    });
  });
}
